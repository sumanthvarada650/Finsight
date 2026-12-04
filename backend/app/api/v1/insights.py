from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import numpy as np
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

from app.api.deps import WorkspaceContext, get_active_workspace_context
from app.core.config import settings
from app.core.money import paise_to_rupees
from app.db.session import get_db
from app.models.entities import (
    Account,
    AuditLog,
    Budget,
    Category,
    Goal,
    RecurringItem,
    Transaction,
)
from app.services.anomaly.detector import anomaly_detector
from app.services.forecasting.engine import forecast_engine
from app.services.recurring.detector import recurring_detector

router = APIRouter(prefix="/insights", tags=["Insights, Anomalies & AI Assistant"])


class AssistantQueryRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=1000)


def _naive_dt(value: datetime) -> datetime:
    return value.replace(tzinfo=None) if value.tzinfo else value


def _compute_empirical_burn(transactions: List[Transaction], days: int = 90) -> tuple[float, float]:
    """Compute mean and standard deviation of daily debit outflow deterministically."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    daily_totals_minor: Dict[str, int] = defaultdict(int)
    for tx in transactions:
        tx_dt = tx.date if tx.date.tzinfo else tx.date.replace(tzinfo=timezone.utc)
        if tx.direction == "debit" and tx_dt >= cutoff:
            daily_totals_minor[tx_dt.strftime("%Y-%m-%d")] += int(tx.amount_minor)

    if not daily_totals_minor:
        return 0.0, 0.0

    daily_rupees = [paise_to_rupees(v) for v in daily_totals_minor.values()]
    mean_burn = float(np.mean(daily_rupees))
    std_burn = float(np.std(daily_rupees)) if len(daily_rupees) > 1 else round(mean_burn * 0.15, 2)
    return round(mean_burn, 2), round(std_burn, 2)


def _detect_workspace_anomalies(
    transactions: List[Transaction],
    category_map: Dict[str, str],
) -> List[Dict[str, Any]]:
    """Run deterministic IQR/Z-score outlier, odd-hour, and fuzzy-duplicate checks."""
    debits = [t for t in transactions if t.direction == "debit"]
    by_category: Dict[str, List[float]] = defaultdict(list)
    for t in debits:
        cat_key = t.category_id or "uncategorized"
        by_category[cat_key].append(paise_to_rupees(int(t.amount_minor)))

    recent_pool = [
        {
            "id": t.id,
            "amount": paise_to_rupees(int(t.amount_minor)),
            "payee_merchant": t.payee_merchant,
            "date": _naive_dt(t.date),
        }
        for t in debits[:120]
    ]

    anomalies: List[Dict[str, Any]] = []
    seen_tx_ids: set[str] = set()

    for idx, t in enumerate(debits[:80]):
        amt = paise_to_rupees(int(t.amount_minor))
        cat_name = category_map.get(t.category_id or "", "General")
        tx_naive = _naive_dt(t.date)
        reasons: List[str] = []
        anomaly_type = t.flag_type or "statistical"
        z_score: Optional[float] = None
        severity = "medium"

        if t.is_flagged and t.flag_reason:
            reasons.append(t.flag_reason)
            severity = "high"

        cat_history = by_category.get(t.category_id or "uncategorized", [])
        outlier = anomaly_detector.detect_category_outliers(amt, cat_history, cat_name)
        if outlier:
            reasons.append(outlier["reason"])
            anomaly_type = outlier["type"]
            z_score = outlier.get("z_score")
            severity = "high"

        odd_hour = anomaly_detector.detect_odd_hours(tx_naive)
        if odd_hour:
            reasons.append(odd_hour["reason"])
            if anomaly_type == "statistical":
                anomaly_type = odd_hour["type"]

        # Exclude self and earlier entries when checking near-time duplicates
        peers = [p for j, p in enumerate(recent_pool) if j > idx and p["id"] != t.id]
        dup = anomaly_detector.detect_fuzzy_duplicate(amt, t.payee_merchant, tx_naive, peers, window_hours=24)
        if dup:
            reasons.append(dup["reason"])
            anomaly_type = "duplicate"
            severity = "high"

        if reasons and t.id not in seen_tx_ids:
            seen_tx_ids.add(t.id)
            anomalies.append(
                {
                    "id": t.id,
                    "transaction_id": t.id,
                    "payee_merchant": t.payee_merchant,
                    "category": cat_name,
                    "amount": amt,
                    "amount_minor": int(t.amount_minor),
                    "date": t.date.isoformat(),
                    "type": anomaly_type,
                    "severity": severity,
                    "z_score": z_score,
                    "is_flagged": bool(t.is_flagged),
                    "reason": reasons[0],
                    "all_reasons": reasons,
                }
            )

    anomalies.sort(key=lambda item: (0 if item["severity"] == "high" else 1, -item["amount"]))
    return anomalies


async def _load_workspace_analytics(
    db: AsyncSession,
    workspace_id: str,
) -> Dict[str, Any]:
    accounts = (
        await db.execute(
            select(Account).where(Account.workspace_id == workspace_id, Account.is_active == True)
        )
    ).scalars().all()
    transactions = (
        await db.execute(
            select(Transaction)
            .where(Transaction.workspace_id == workspace_id, Transaction.is_deleted == False)
            .order_by(Transaction.date.desc())
        )
    ).scalars().all()
    categories = (
        await db.execute(
            select(Category).where((Category.workspace_id == None) | (Category.workspace_id == workspace_id))
        )
    ).scalars().all()
    budgets = (
        await db.execute(select(Budget).where(Budget.workspace_id == workspace_id))
    ).scalars().all()
    goals = (
        await db.execute(select(Goal).where(Goal.workspace_id == workspace_id))
    ).scalars().all()
    saved_recurring = (
        await db.execute(
            select(RecurringItem).where(RecurringItem.workspace_id == workspace_id, RecurringItem.is_active == True)
        )
    ).scalars().all()

    category_map = {c.id: c.name for c in categories}
    total_balance_minor = sum(int(a.posted_balance_minor) for a in accounts)

    cutoff_30 = datetime.now(timezone.utc) - timedelta(days=30)
    inflow_30_minor = 0
    outflow_30_minor = 0
    spend_by_cat_minor: Dict[str, int] = defaultdict(int)
    for tx in transactions:
        tx_dt = tx.date if tx.date.tzinfo else tx.date.replace(tzinfo=timezone.utc)
        if tx_dt >= cutoff_30:
            if tx.direction == "credit":
                inflow_30_minor += int(tx.amount_minor)
            else:
                outflow_30_minor += int(tx.amount_minor)
                spend_by_cat_minor[category_map.get(tx.category_id or "", "Uncategorized")] += int(tx.amount_minor)

    tx_dicts = [
        {
            "id": t.id,
            "payee_merchant": t.payee_merchant,
            "amount": paise_to_rupees(t.signed_amount_minor),
            "date": _naive_dt(t.date),
            "description": t.description or "",
        }
        for t in transactions
    ]
    detected_recurring = recurring_detector.detect_recurring_patterns(tx_dicts)
    if not detected_recurring and saved_recurring:
        now = datetime.now(timezone.utc)
        detected_recurring = [
            {
                "payee_merchant": item.payee_merchant,
                "recurring_type": item.recurring_type,
                "frequency": item.frequency,
                "amount": paise_to_rupees(int(item.amount_minor)),
                "last_seen_date": item.last_seen_date.strftime("%Y-%m-%d"),
                "next_due_date": item.next_due_date.strftime("%Y-%m-%d"),
                "days_until_due": max(0, (item.next_due_date - now).days),
                "confidence": round(float(item.confidence), 2),
                "confidence_label": f"{int(round(float(item.confidence) * 100))}%",
                "occurrences_detected": 2,
            }
            for item in saved_recurring
        ]

    anomalies = _detect_workspace_anomalies(transactions, category_map)

    return {
        "accounts": accounts,
        "transactions": transactions,
        "category_map": category_map,
        "budgets": budgets,
        "goals": goals,
        "recurring": detected_recurring,
        "anomalies": anomalies,
        "total_balance_minor": total_balance_minor,
        "inflow_30_minor": inflow_30_minor,
        "outflow_30_minor": outflow_30_minor,
        "spend_by_cat_minor": spend_by_cat_minor,
    }


@router.get("/recurring")
async def get_recurring_items(
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    data = await _load_workspace_analytics(db, ctx.workspace.id)
    return data["recurring"]


@router.get("/forecast")
async def get_cashflow_forecast(
    what_if_spend_reduction_pct: float = Query(0.0, ge=-50.0, le=50.0),
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    data = await _load_workspace_analytics(db, ctx.workspace.id)
    current_balance = paise_to_rupees(data["total_balance_minor"])
    mean_burn, std_burn = _compute_empirical_burn(data["transactions"])
    factor = 1.0 - (what_if_spend_reduction_pct / 100.0)

    return forecast_engine.forecast_cash_flow(
        current_balance=current_balance,
        daily_discretionary_burn=mean_burn,
        daily_burn_std=std_burn,
        upcoming_recurring_items=data["recurring"],
        horizon_days=30,
        what_if_factor=factor,
        shortage_threshold=15000.0,
    )


@router.get("/anomalies")
async def list_workspace_anomalies(
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    data = await _load_workspace_analytics(db, ctx.workspace.id)
    anomalies = data["anomalies"]
    return {
        "workspace_id": ctx.workspace.id,
        "total_scanned": len(data["transactions"]),
        "anomaly_count": len(anomalies),
        "high_severity_count": sum(1 for a in anomalies if a["severity"] == "high"),
        "items": anomalies,
    }


@router.post("/anomalies/{tx_id}/dismiss")
async def dismiss_workspace_anomaly(
    tx_id: str,
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    if ctx.membership.role == "viewer":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Viewers cannot dismiss alerts")

    tx = (
        await db.execute(
            select(Transaction).where(
                Transaction.id == tx_id,
                Transaction.workspace_id == ctx.workspace.id,
                Transaction.is_deleted == False,
            )
        )
    ).scalars().first()
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found in active workspace")

    tx.is_flagged = False
    tx.needs_review = False
    tx.flag_reason = None
    db.add(
        AuditLog(
            workspace_id=ctx.workspace.id,
            user_id=ctx.user.id,
            action="DISMISS_ANOMALY",
            entity_type="transaction",
            entity_id=tx.id,
            new_values={"is_flagged": False},
        )
    )
    await db.commit()
    return {"success": True, "transaction_id": tx.id}


@router.get("/recommendations")
async def get_workspace_recommendations(
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    data = await _load_workspace_analytics(db, ctx.workspace.id)
    balance_inr = paise_to_rupees(data["total_balance_minor"])
    inflow_30 = paise_to_rupees(data["inflow_30_minor"])
    outflow_30 = paise_to_rupees(data["outflow_30_minor"])
    mean_burn, _ = _compute_empirical_burn(data["transactions"])

    savings_rate_pct = round(((inflow_30 - outflow_30) / inflow_30) * 100.0, 1) if inflow_30 > 0 else 0.0
    runway_days = int(balance_inr / mean_burn) if mean_burn > 0 else (90 if balance_inr > 0 else 0)

    # Compute deterministic 0-100 financial health score
    score = 50
    if inflow_30 > 0:
        if savings_rate_pct >= 25:
            score += 25
        elif savings_rate_pct >= 10:
            score += 15
        elif savings_rate_pct < 0:
            score -= 20
    if runway_days >= 60:
        score += 15
    elif runway_days >= 30:
        score += 8
    elif balance_inr > 0:
        score -= 5

    if len(data["budgets"]) > 0:
        score += 10
    if len(data["anomalies"]) == 0 and len(data["transactions"]) > 0:
        score += 5
    elif len(data["anomalies"]) >= 3:
        score -= 10
    health_score = max(10, min(100, score))

    recommendations: List[Dict[str, Any]] = []

    if outflow_30 > 0 and data["spend_by_cat_minor"]:
        top_cat, top_minor = max(data["spend_by_cat_minor"].items(), key=lambda x: x[1])
        top_inr = paise_to_rupees(top_minor)
        share_pct = round((top_minor / data["outflow_30_minor"]) * 100.0, 1)
        recommendations.append(
            {
                "id": "rec_top_category",
                "priority": "high" if share_pct >= 35 else "medium",
                "title": f"Optimize {top_cat} Spend ({share_pct}% of 30-day outflow)",
                "summary": (
                    f"{top_cat} accounted for ₹{top_inr:,.0f} out of ₹{outflow_30:,.0f} spent in the last 30 days. "
                    f"Reducing discretionary {top_cat} spend by 10% frees ₹{round(top_inr * 0.10):,} monthly."
                ),
                "action_href": "/budgets",
                "action_label": "Adjust Category Budget",
            }
        )

    for b in data["budgets"]:
        cat_name = data["category_map"].get(b.category_id, "Category")
        spent_minor = data["spend_by_cat_minor"].get(cat_name, 0)
        if b.monthly_limit_minor > 0:
            util = round((spent_minor / b.monthly_limit_minor) * 100.0, 1)
            if util >= 80.0:
                recommendations.append(
                    {
                        "id": f"rec_budget_{b.id}",
                        "priority": "high" if util >= 100.0 else "medium",
                        "title": f"{cat_name} Budget at {util}% Utilization",
                        "summary": (
                            f"Spent ₹{paise_to_rupees(spent_minor):,.0f} against a monthly cap of "
                            f"₹{paise_to_rupees(int(b.monthly_limit_minor)):,.0f}."
                        ),
                        "action_href": "/budgets",
                        "action_label": "Review Budget",
                    }
                )

    if data["anomalies"]:
        recommendations.append(
            {
                "id": "rec_anomalies",
                "priority": "high",
                "title": f"Review {len(data['anomalies'])} Flagged Unusual Transaction(s)",
                "summary": data["anomalies"][0]["reason"],
                "action_href": "/unusual-spending",
                "action_label": "Inspect Alerts",
            }
        )

    if data["recurring"]:
        monthly_rec_total = round(sum(float(item.get("amount", 0.0)) for item in data["recurring"]), 2)
        recommendations.append(
            {
                "id": "rec_recurring",
                "priority": "low",
                "title": f"Audit {len(data['recurring'])} Recurring Commitments (₹{monthly_rec_total:,.0f})",
                "summary": "Review recurring subscriptions and utility auto-debits to eliminate unused renewals.",
                "action_href": "/subscriptions",
                "action_label": "View Subscriptions",
            }
        )

    if not recommendations:
        recommendations.append(
            {
                "id": "rec_onboard",
                "priority": "medium",
                "title": "Import Bank Statements or Add Budgets to Unlock Personalized Coaching",
                "summary": (
                    f"Workspace balance is ₹{balance_inr:,.0f} across {len(data['accounts'])} account(s). "
                    "Import CSV/XLSX statements or seed demo history to generate spend-ratio & runway analytics."
                ),
                "action_href": "/import",
                "action_label": "Import Statements",
            }
        )

    return {
        "workspace_id": ctx.workspace.id,
        "workspace_type": ctx.workspace.workspace_type,
        "health_score": health_score,
        "metrics": {
            "total_balance": balance_inr,
            "inflow_30d": inflow_30,
            "outflow_30d": outflow_30,
            "savings_rate_pct": savings_rate_pct,
            "daily_burn": mean_burn,
            "runway_days": runway_days,
        },
        "items": recommendations,
    }


@router.get("/feed")
async def get_insights_feed(
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    data = await _load_workspace_analytics(db, ctx.workspace.id)
    outflow_30 = paise_to_rupees(data["outflow_30_minor"])
    inflow_30 = paise_to_rupees(data["inflow_30_minor"])
    balance_inr = paise_to_rupees(data["total_balance_minor"])
    feed: List[Dict[str, Any]] = []

    if data["anomalies"]:
        top = data["anomalies"][0]
        feed.append(
            {
                "id": f"anomaly_{top['id']}",
                "workspace_id": ctx.workspace.id,
                "category": "Anomaly Detection",
                "severity": "warning",
                "title": f"Unusual Activity at {top['payee_merchant']} (₹{top['amount']:,.0f})",
                "description": top["reason"],
                "why": f"Detected via deterministic IQR/Z-score & rule engine across {len(data['transactions'])} ledger rows.",
                "action_label": "Review Unusual Spending",
                "action_href": "/unusual-spending",
            }
        )

    if data["spend_by_cat_minor"]:
        top_cat, top_minor = max(data["spend_by_cat_minor"].items(), key=lambda x: x[1])
        share = round((top_minor / max(1, data["outflow_30_minor"])) * 100.0, 1)
        feed.append(
            {
                "id": "top_category_30d",
                "workspace_id": ctx.workspace.id,
                "category": "Category Concentration",
                "severity": "warning" if share >= 40 else "info",
                "title": f"{top_cat} Leads 30-Day Spending ({share}%)",
                "description": f"Total {top_cat} spend is ₹{paise_to_rupees(top_minor):,.0f} out of ₹{outflow_30:,.0f} total outflows.",
                "why": "Exact integer minor-unit SQL aggregation across non-deleted debit transactions in the last 30 days.",
                "action_label": "View Expense Analysis",
                "action_href": "/expense-analysis",
            }
        )

    if data["recurring"]:
        total_rec = sum(float(r.get("amount", 0.0)) for r in data["recurring"])
        feed.append(
            {
                "id": "recurring_summary",
                "workspace_id": ctx.workspace.id,
                "category": "Recurring Commitments",
                "severity": "info",
                "title": f"{len(data['recurring'])} Recurring Payee(s) Tracked (₹{total_rec:,.0f})",
                "description": f"Next upcoming payment: {data['recurring'][0]['payee_merchant']} on {data['recurring'][0]['next_due_date']}.",
                "why": "Periodicity clustering over historical debit intervals and merchant names.",
                "action_label": "Manage Subscriptions",
                "action_href": "/subscriptions",
            }
        )

    for g in data["goals"][:2]:
        pct = round((g.current_amount_minor / max(1, g.target_amount_minor)) * 100.0, 1)
        feed.append(
            {
                "id": f"goal_{g.id}",
                "workspace_id": ctx.workspace.id,
                "category": "Savings Goal Progress",
                "severity": "info",
                "title": f"{g.name}: {pct}% Funded",
                "description": (
                    f"Saved ₹{paise_to_rupees(int(g.current_amount_minor)):,.0f} of "
                    f"₹{paise_to_rupees(int(g.target_amount_minor)):,.0f} target."
                ),
                "why": "Computed directly from workspace goal balances.",
                "action_label": "View Financial Goals",
                "action_href": "/goals",
            }
        )

    if not feed:
        feed.append(
            {
                "id": "workspace_snapshot",
                "workspace_id": ctx.workspace.id,
                "category": "Workspace Snapshot",
                "severity": "info",
                "title": f"Ready in {ctx.workspace.name}",
                "description": (
                    f"Current settled balance: ₹{balance_inr:,.0f}. 30-day inflows: ₹{inflow_30:,.0f}, "
                    f"outflows: ₹{outflow_30:,.0f}. Import a statement to populate spend insights."
                ),
                "why": "Live SQL query on active workspace accounts and ledger transactions.",
                "action_label": "Open Statement Import",
                "action_href": "/import",
            }
        )

    return feed


@router.post("/assistant")
async def ask_grounded_assistant(
    req: AssistantQueryRequest,
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    data = await _load_workspace_analytics(db, ctx.workspace.id)
    balance_inr = paise_to_rupees(data["total_balance_minor"])
    inflow_30 = paise_to_rupees(data["inflow_30_minor"])
    outflow_30 = paise_to_rupees(data["outflow_30_minor"])
    mean_burn, std_burn = _compute_empirical_burn(data["transactions"])

    top_categories = sorted(
        [(k, paise_to_rupees(v)) for k, v in data["spend_by_cat_minor"].items()],
        key=lambda item: -item[1],
    )[:3]

    forecast_summary = forecast_engine.forecast_cash_flow(
        current_balance=balance_inr,
        daily_discretionary_burn=mean_burn,
        daily_burn_std=std_burn,
        upcoming_recurring_items=data["recurring"],
        horizon_days=30,
        what_if_factor=1.0,
        shortage_threshold=15000.0,
    )

    cited_metrics = {
        "workspace_name": ctx.workspace.name,
        "workspace_type": ctx.workspace.workspace_type,
        "settled_balance_inr": balance_inr,
        "inflow_30d_inr": inflow_30,
        "outflow_30d_inr": outflow_30,
        "net_30d_inr": round(inflow_30 - outflow_30, 2),
        "daily_burn_inr": mean_burn,
        "projected_30d_balance_inr": forecast_summary.get("month_end_balance", balance_inr),
        "anomaly_count": len(data["anomalies"]),
        "recurring_count": len(data["recurring"]),
        "top_categories_30d": [{"category": c, "amount_inr": amt} for c, amt in top_categories],
    }

    q = req.question.lower()
    if any(w in q for w in ["anomal", "unusual", "fraud", "flag", "suspicious"]):
        if data["anomalies"]:
            top_a = data["anomalies"][0]
            deterministic_answer = (
                f"Detected {len(data['anomalies'])} unusual transaction(s) in {ctx.workspace.name}. "
                f"Highest-priority alert: {top_a['payee_merchant']} for ₹{top_a['amount']:,.0f} — {top_a['reason']}."
            )
        else:
            deterministic_answer = (
                f"No statistical anomalies, odd-hour spikes, or near-time duplicates were found across "
                f"{len(data['transactions'])} transactions in {ctx.workspace.name}."
            )
    elif any(w in q for w in ["forecast", "project", "runway", "month-end", "shortage"]):
        proj = forecast_summary.get("month_end_balance", balance_inr)
        shortage_msg = (
            " Shortage risk detected within 30 days."
            if forecast_summary.get("shortage_warning")
            else " No cash shortage projected above ₹15,000 threshold."
        )
        deterministic_answer = (
            f"Starting from a settled balance of ₹{balance_inr:,.0f} with empirical daily burn of "
            f"₹{mean_burn:,.0f}/day and {len(data['recurring'])} recurring item(s), the deterministic 30-day "
            f"projected balance is ₹{proj:,.0f}.{shortage_msg}"
        )
    elif any(w in q for w in ["budget", "category", "spend", "expense"]):
        cats_str = (
            ", ".join(f"{c} (₹{amt:,.0f})" for c, amt in top_categories)
            if top_categories
            else "no categorized debit transactions yet"
        )
        deterministic_answer = (
            f"In the past 30 days for {ctx.workspace.name}, total outflow is ₹{outflow_30:,.0f} against "
            f"₹{inflow_30:,.0f} inflow (net ₹{inflow_30 - outflow_30:,.0f}). Top spend categories: {cats_str}."
        )
    else:
        cats_str = (
            ", ".join(f"{c} (₹{amt:,.0f})" for c, amt in top_categories)
            if top_categories
            else "none yet"
        )
        deterministic_answer = (
            f"Verified summary for {ctx.workspace.name} ({ctx.workspace.workspace_type}): "
            f"settled balance ₹{balance_inr:,.0f}, 30-day inflow ₹{inflow_30:,.0f}, outflow ₹{outflow_30:,.0f}, "
            f"30-day projected balance ₹{forecast_summary.get('month_end_balance', balance_inr):,.0f}. "
            f"Top categories: {cats_str}. Flagged anomalies: {len(data['anomalies'])}."
        )

    answer = deterministic_answer
    grounding_mode = "deterministic_sql"

    if settings.GEMINI_API_KEY and "your_" not in settings.GEMINI_API_KEY.lower():
        try:
            import google.generativeai as genai  # type: ignore

            genai.configure(api_key=settings.GEMINI_API_KEY)
            model = genai.GenerativeModel("gemini-1.5-flash")
            prompt = (
                "You are FinSight's financial explainer. Answer the user's question in 3 concise sentences "
                "using ONLY the exact verified JSON metrics below. Never invent, round arbitrarily, or contradict "
                f"any number.\nMetrics JSON: {cited_metrics}\nQuestion: {req.question}"
            )
            gen_resp = model.generate_content(prompt)
            if getattr(gen_resp, "text", None):
                answer = gen_resp.text.strip()
                grounding_mode = "gemini_grounded"
        except Exception:
            grounding_mode = "deterministic_sql"

    return {
        "answer": answer,
        "grounding_mode": grounding_mode,
        "cited_metrics": cited_metrics,
        "suggestions": [
            "Which categories led my last 30 days of spending?",
            "What is my 30-day projected balance?",
            "Do I have any unusual spending alerts?",
        ],
    }
