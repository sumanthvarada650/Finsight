import csv
import io
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

from app.api.deps import WorkspaceContext, get_active_workspace_context
from app.core.money import apply_bps, paise_to_rupees, rupees_to_paise
from app.db.session import get_db
from app.models.entities import (
    Account,
    AuditLog,
    BusinessInvoice,
    BusinessParty,
    BusinessSale,
    InventoryItem,
    InventoryMovement,
    Transaction,
)

router = APIRouter(prefix="/business", tags=["Small Business Module"])


class CreatePartyRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    party_type: str = Field(..., pattern="^(customer|supplier)$")
    phone: Optional[str] = None
    email: Optional[str] = None
    gstin: Optional[str] = None
    address: Optional[str] = None


class CreateInventoryRequest(BaseModel):
    sku: str = Field(..., min_length=1, max_length=64)
    name: str = Field(..., min_length=1, max_length=200)
    unit: str = "pcs"
    unit_cost: float = Field(..., ge=0)
    selling_price: float = Field(..., ge=0)
    quantity_on_hand: int = Field(0, ge=0)
    reorder_level: int = Field(5, ge=0)


class AdjustStockRequest(BaseModel):
    movement_type: str = Field(..., pattern="^(stock_in|sale_out|adjustment)$")
    quantity_delta: int


class CreateSaleRequest(BaseModel):
    party_id: Optional[str] = None
    inventory_item_id: Optional[str] = None
    quantity: int = Field(1, ge=1)
    gross_amount: Optional[float] = Field(None, gt=0)
    tax_rate_pct: float = Field(18.0, ge=0, le=28)
    payment_mode: str = "upi"


class CreateInvoiceRequest(BaseModel):
    party_name: str = Field(..., min_length=1, max_length=255)
    party_type: str = Field("customer", pattern="^(customer|supplier)$")
    gstin: Optional[str] = None
    invoice_number: str = Field(..., min_length=1, max_length=50)
    invoice_type: str = Field("receivable", pattern="^(receivable|payable)$")
    amount: float = Field(..., gt=0)
    tax_rate_pct: float = Field(18.0, ge=0, le=28)
    due_date: str
    notes: Optional[str] = None


def _require_business_workspace(ctx: WorkspaceContext) -> None:
    if ctx.workspace.workspace_type != "business":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: endpoint requires an authorized business workspace",
        )


def _require_writer(ctx: WorkspaceContext) -> None:
    if ctx.membership.role == "viewer":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Viewers have read-only access")


def _parse_due_date(raw: str) -> datetime:
    try:
        dt = datetime.strptime(raw[:10], "%Y-%m-%d")
        return dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return datetime.now(timezone.utc) + timedelta(days=30)


@router.get("/overview")
async def get_business_overview(
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    _require_business_workspace(ctx)
    ws_id = ctx.workspace.id

    sales = (await db.execute(select(BusinessSale).where(BusinessSale.workspace_id == ws_id))).scalars().all()
    invoices = (await db.execute(select(BusinessInvoice).where(BusinessInvoice.workspace_id == ws_id))).scalars().all()
    items = (await db.execute(select(InventoryItem).where(InventoryItem.workspace_id == ws_id, InventoryItem.is_active == True))).scalars().all()
    parties = (await db.execute(select(BusinessParty).where(BusinessParty.workspace_id == ws_id))).scalars().all()
    txs = (
        await db.execute(
            select(Transaction).where(Transaction.workspace_id == ws_id, Transaction.is_deleted == False)
        )
    ).scalars().all()

    total_sales_minor = sum(int(s.net_amount_minor) for s in sales)
    total_cogs_minor = sum(int(s.cogs_minor) for s in sales)
    tx_expenses_minor = sum(int(t.amount_minor) for t in txs if t.direction == "debit")
    payable_expenses_minor = sum(int(inv.total_amount_minor) for inv in invoices if inv.invoice_type == "payable")
    total_expenses_minor = tx_expenses_minor + payable_expenses_minor + total_cogs_minor

    pending_receivables_minor = sum(
        int(inv.total_amount_minor) for inv in invoices if inv.invoice_type == "receivable" and inv.status != "paid"
    )
    pending_payables_minor = sum(
        int(inv.total_amount_minor) for inv in invoices if inv.invoice_type == "payable" and inv.status != "paid"
    )
    inventory_value_minor = sum(int(i.unit_cost_minor) * int(i.quantity_on_hand) for i in items)
    low_stock_count = sum(1 for i in items if int(i.quantity_on_hand) <= int(i.reorder_level))

    return {
        "workspace_id": ws_id,
        "business_name": ctx.workspace.name,
        "kpis": {
            "monthly_sales_minor": total_sales_minor,
            "monthly_expenses_minor": total_expenses_minor,
            "net_profit_minor": total_sales_minor - total_expenses_minor,
            "pending_receivables_minor": pending_receivables_minor,
            "pending_payables_minor": pending_payables_minor,
            "inventory_value_minor": inventory_value_minor,
            "low_stock_count": low_stock_count,
            "party_count": len(parties),
            "invoice_count": len(invoices),
            "sales_count": len(sales),
        },
    }


@router.get("/parties")
async def list_business_parties(
    party_type: Optional[str] = Query(None),
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    _require_business_workspace(ctx)
    stmt = select(BusinessParty).where(BusinessParty.workspace_id == ctx.workspace.id)
    if party_type:
        stmt = stmt.where(BusinessParty.party_type == party_type)
    parties = (await db.execute(stmt.order_by(BusinessParty.created_at.desc()))).scalars().all()
    return [
        {
            "id": p.id,
            "name": p.name,
            "party_type": p.party_type,
            "phone": p.phone,
            "email": p.email,
            "gstin": p.gstin,
            "address": p.address,
            "net_balance_minor": int(p.net_balance_minor),
            "net_balance": paise_to_rupees(int(p.net_balance_minor)),
        }
        for p in parties
    ]


@router.post("/parties", status_code=status.HTTP_201_CREATED)
async def create_business_party(
    req: CreatePartyRequest,
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    _require_business_workspace(ctx)
    _require_writer(ctx)
    party = BusinessParty(
        workspace_id=ctx.workspace.id,
        user_id=ctx.user.id,
        name=req.name.strip(),
        party_type=req.party_type,
        phone=req.phone,
        email=req.email,
        gstin=req.gstin.upper() if req.gstin else None,
        address=req.address,
        net_balance_minor=0,
    )
    db.add(party)
    await db.commit()
    await db.refresh(party)
    return {"success": True, "id": party.id, "name": party.name, "party_type": party.party_type}


@router.get("/inventory")
async def list_inventory_items(
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    _require_business_workspace(ctx)
    items = (
        await db.execute(
            select(InventoryItem)
            .where(InventoryItem.workspace_id == ctx.workspace.id, InventoryItem.is_active == True)
            .order_by(InventoryItem.created_at.desc())
        )
    ).scalars().all()
    return [
        {
            "id": i.id,
            "sku": i.sku,
            "name": i.name,
            "unit": i.unit,
            "unit_cost": paise_to_rupees(int(i.unit_cost_minor)),
            "selling_price": paise_to_rupees(int(i.selling_price_minor)),
            "quantity_on_hand": int(i.quantity_on_hand),
            "reorder_level": int(i.reorder_level),
            "is_low_stock": int(i.quantity_on_hand) <= int(i.reorder_level),
            "valuation": paise_to_rupees(int(i.unit_cost_minor) * int(i.quantity_on_hand)),
        }
        for i in items
    ]


@router.post("/inventory", status_code=status.HTTP_201_CREATED)
async def create_inventory_item(
    req: CreateInventoryRequest,
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    _require_business_workspace(ctx)
    _require_writer(ctx)

    existing = (
        await db.execute(
            select(InventoryItem).where(
                InventoryItem.workspace_id == ctx.workspace.id,
                InventoryItem.sku == req.sku.strip().upper(),
            )
        )
    ).scalars().first()
    if existing:
        raise HTTPException(status_code=400, detail="SKU already exists in this business workspace")

    item = InventoryItem(
        workspace_id=ctx.workspace.id,
        sku=req.sku.strip().upper(),
        name=req.name.strip(),
        unit=req.unit.strip(),
        unit_cost_minor=rupees_to_paise(req.unit_cost),
        selling_price_minor=rupees_to_paise(req.selling_price),
        quantity_on_hand=req.quantity_on_hand,
        reorder_level=req.reorder_level,
    )
    db.add(item)
    await db.flush()

    if req.quantity_on_hand > 0:
        db.add(
            InventoryMovement(
                workspace_id=ctx.workspace.id,
                item_id=item.id,
                movement_type="stock_in",
                quantity_delta=req.quantity_on_hand,
                unit_cost_minor=item.unit_cost_minor,
                reference_type="opening_stock",
            )
        )
    await db.commit()
    return {"success": True, "id": item.id, "sku": item.sku}


@router.post("/inventory/{item_id}/adjust")
async def adjust_inventory_stock(
    item_id: str,
    req: AdjustStockRequest,
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    _require_business_workspace(ctx)
    _require_writer(ctx)

    item = (
        await db.execute(
            select(InventoryItem).where(InventoryItem.id == item_id, InventoryItem.workspace_id == ctx.workspace.id)
        )
    ).scalars().first()
    if not item:
        raise HTTPException(status_code=404, detail="Inventory item not found")

    delta = req.quantity_delta if req.movement_type != "sale_out" else -abs(req.quantity_delta)
    new_qty = int(item.quantity_on_hand) + delta
    if new_qty < 0:
        raise HTTPException(status_code=400, detail="Insufficient inventory stock for adjustment")

    item.quantity_on_hand = new_qty
    db.add(
        InventoryMovement(
            workspace_id=ctx.workspace.id,
            item_id=item.id,
            movement_type=req.movement_type,
            quantity_delta=delta,
            unit_cost_minor=int(item.unit_cost_minor),
            reference_type="manual_adjustment",
        )
    )
    await db.commit()
    return {"success": True, "item_id": item.id, "quantity_on_hand": new_qty}


@router.get("/sales")
async def list_business_sales(
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    _require_business_workspace(ctx)
    sales = (
        await db.execute(
            select(BusinessSale)
            .where(BusinessSale.workspace_id == ctx.workspace.id)
            .order_by(BusinessSale.sold_at.desc())
        )
    ).scalars().all()
    return [
        {
            "id": s.id,
            "party_id": s.party_id,
            "gross_amount": paise_to_rupees(int(s.gross_amount_minor)),
            "tax_amount": paise_to_rupees(int(s.tax_amount_minor)),
            "net_amount": paise_to_rupees(int(s.net_amount_minor)),
            "cogs": paise_to_rupees(int(s.cogs_minor)),
            "payment_mode": s.payment_mode,
            "sold_at": s.sold_at.isoformat(),
        }
        for s in sales
    ]


@router.post("/sales", status_code=status.HTTP_201_CREATED)
async def create_business_sale(
    req: CreateSaleRequest,
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    _require_business_workspace(ctx)
    _require_writer(ctx)

    cogs_minor = 0
    gross_minor = rupees_to_paise(req.gross_amount) if req.gross_amount is not None else 0

    if req.inventory_item_id:
        item = (
            await db.execute(
                select(InventoryItem).where(
                    InventoryItem.id == req.inventory_item_id,
                    InventoryItem.workspace_id == ctx.workspace.id,
                )
            )
        ).scalars().first()
        if not item:
            raise HTTPException(status_code=404, detail="Inventory item not found in business workspace")
        if int(item.quantity_on_hand) < req.quantity:
            raise HTTPException(status_code=400, detail=f"Only {item.quantity_on_hand} units of {item.name} in stock")
        item.quantity_on_hand = int(item.quantity_on_hand) - req.quantity
        cogs_minor = int(item.unit_cost_minor) * req.quantity
        if gross_minor == 0:
            gross_minor = int(item.selling_price_minor) * req.quantity
        db.add(
            InventoryMovement(
                workspace_id=ctx.workspace.id,
                item_id=item.id,
                movement_type="sale_out",
                quantity_delta=-req.quantity,
                unit_cost_minor=int(item.unit_cost_minor),
                reference_type="sale",
            )
        )

    if gross_minor <= 0:
        raise HTTPException(status_code=400, detail="Sale gross_amount must be positive")

    gst_bps = rupees_to_paise(req.tax_rate_pct)
    tax_minor = apply_bps(gross_minor, gst_bps)
    net_minor = gross_minor + tax_minor

    acc = (
        await db.execute(select(Account).where(Account.workspace_id == ctx.workspace.id, Account.is_active == True))
    ).scalars().first()
    if acc:
        acc.available_balance_minor = int(acc.available_balance_minor) + net_minor
        acc.posted_balance_minor = int(acc.posted_balance_minor) + net_minor

    sale = BusinessSale(
        workspace_id=ctx.workspace.id,
        party_id=req.party_id,
        account_id=acc.id if acc else None,
        gross_amount_minor=gross_minor,
        tax_amount_minor=tax_minor,
        net_amount_minor=net_minor,
        cogs_minor=cogs_minor,
        payment_mode=req.payment_mode,
        sold_at=datetime.now(timezone.utc),
    )
    db.add(sale)
    db.add(
        AuditLog(
            workspace_id=ctx.workspace.id,
            user_id=ctx.user.id,
            action="RECORD_BUSINESS_SALE",
            entity_type="business_sale",
            entity_id=sale.id,
            new_values={"net_amount_minor": net_minor, "cogs_minor": cogs_minor},
        )
    )
    await db.commit()
    return {
        "success": True,
        "id": sale.id,
        "gross_amount": paise_to_rupees(gross_minor),
        "tax_amount": paise_to_rupees(tax_minor),
        "net_amount": paise_to_rupees(net_minor),
        "cogs": paise_to_rupees(cogs_minor),
    }


@router.get("/invoices")
async def list_business_invoices(
    invoice_type: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    _require_business_workspace(ctx)
    stmt = select(BusinessInvoice).where(BusinessInvoice.workspace_id == ctx.workspace.id)
    if invoice_type:
        stmt = stmt.where(BusinessInvoice.invoice_type == invoice_type)
    if status_filter:
        stmt = stmt.where(BusinessInvoice.status == status_filter)
    invoices = (await db.execute(stmt.order_by(BusinessInvoice.created_at.desc()))).scalars().all()

    parties = (
        await db.execute(select(BusinessParty).where(BusinessParty.workspace_id == ctx.workspace.id))
    ).scalars().all()
    party_map = {p.id: p for p in parties}

    return [
        {
            "id": inv.id,
            "invoice_number": inv.invoice_number,
            "invoice_type": inv.invoice_type,
            "party_name": party_map[inv.party_id].name if inv.party_id in party_map else "Party",
            "gstin": party_map[inv.party_id].gstin if inv.party_id in party_map else None,
            "taxable_value": paise_to_rupees(int(inv.subtotal_minor)),
            "tax_amount": paise_to_rupees(int(inv.tax_amount_minor)),
            "total_amount": paise_to_rupees(int(inv.total_amount_minor)),
            "gst_rate_pct": round(int(inv.gst_rate_bps) / 100.0, 2),
            "due_date": inv.due_date.strftime("%Y-%m-%d"),
            "status": inv.status,
            "notes": inv.notes,
        }
        for inv in invoices
    ]


@router.post("/invoices", status_code=status.HTTP_201_CREATED)
async def create_invoice(
    req: CreateInvoiceRequest,
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    _require_business_workspace(ctx)
    _require_writer(ctx)

    existing_inv = (
        await db.execute(
            select(BusinessInvoice).where(
                BusinessInvoice.workspace_id == ctx.workspace.id,
                BusinessInvoice.invoice_number == req.invoice_number.strip(),
            )
        )
    ).scalars().first()
    if existing_inv:
        raise HTTPException(status_code=400, detail="Invoice number already exists in workspace")

    party = (
        await db.execute(
            select(BusinessParty).where(
                BusinessParty.workspace_id == ctx.workspace.id,
                BusinessParty.name == req.party_name.strip(),
            )
        )
    ).scalars().first()
    if not party:
        party = BusinessParty(
            workspace_id=ctx.workspace.id,
            user_id=ctx.user.id,
            name=req.party_name.strip(),
            party_type=req.party_type,
            gstin=req.gstin.upper() if req.gstin else None,
            net_balance_minor=0,
        )
        db.add(party)
        await db.flush()

    subtotal_minor = rupees_to_paise(req.amount)
    gst_bps = rupees_to_paise(req.tax_rate_pct)
    tax_minor = apply_bps(subtotal_minor, gst_bps)
    total_minor = subtotal_minor + tax_minor

    if req.invoice_type == "receivable":
        party.net_balance_minor = int(party.net_balance_minor) + total_minor
    else:
        party.net_balance_minor = int(party.net_balance_minor) - total_minor

    inv = BusinessInvoice(
        workspace_id=ctx.workspace.id,
        user_id=ctx.user.id,
        party_id=party.id,
        invoice_number=req.invoice_number.strip(),
        invoice_type=req.invoice_type,
        subtotal_minor=subtotal_minor,
        gst_rate_bps=gst_bps,
        tax_amount_minor=tax_minor,
        total_amount_minor=total_minor,
        due_date=_parse_due_date(req.due_date),
        status="pending",
        notes=req.notes,
    )
    db.add(inv)
    db.add(
        AuditLog(
            workspace_id=ctx.workspace.id,
            user_id=ctx.user.id,
            action="CREATE_INVOICE",
            entity_type="business_invoice",
            entity_id=inv.id,
            new_values={"invoice_number": inv.invoice_number, "total_amount_minor": total_minor},
        )
    )
    await db.commit()
    await db.refresh(inv)
    return {
        "success": True,
        "invoice_id": inv.id,
        "invoice_number": inv.invoice_number,
        "subtotal_minor": subtotal_minor,
        "tax_amount_minor": tax_minor,
        "total_amount_minor": total_minor,
        "taxable_value": paise_to_rupees(subtotal_minor),
        "tax_amount": paise_to_rupees(tax_minor),
        "total_amount": paise_to_rupees(total_minor),
    }


@router.post("/invoices/{invoice_id}/mark-paid")
async def mark_invoice_paid(
    invoice_id: str,
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    _require_business_workspace(ctx)
    _require_writer(ctx)

    inv = (
        await db.execute(
            select(BusinessInvoice).where(
                BusinessInvoice.id == invoice_id,
                BusinessInvoice.workspace_id == ctx.workspace.id,
            )
        )
    ).scalars().first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    if inv.status == "paid":
        return {"success": True, "invoice_id": inv.id, "status": "paid"}

    inv.status = "paid"
    party = (await db.execute(select(BusinessParty).where(BusinessParty.id == inv.party_id))).scalars().first()
    if party:
        if inv.invoice_type == "receivable":
            party.net_balance_minor = int(party.net_balance_minor) - int(inv.total_amount_minor)
        else:
            party.net_balance_minor = int(party.net_balance_minor) + int(inv.total_amount_minor)

    acc = (
        await db.execute(select(Account).where(Account.workspace_id == ctx.workspace.id, Account.is_active == True))
    ).scalars().first()
    if acc:
        delta = int(inv.total_amount_minor) if inv.invoice_type == "receivable" else -int(inv.total_amount_minor)
        acc.available_balance_minor = int(acc.available_balance_minor) + delta
        acc.posted_balance_minor = int(acc.posted_balance_minor) + delta

    await db.commit()
    return {"success": True, "invoice_id": inv.id, "status": "paid"}


@router.get("/aging-report")
async def get_aging_report(
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    _require_business_workspace(ctx)
    invoices = (
        await db.execute(
            select(BusinessInvoice).where(
                BusinessInvoice.workspace_id == ctx.workspace.id,
                BusinessInvoice.status != "paid",
            )
        )
    ).scalars().all()
    now = datetime.now(timezone.utc)

    def _bucketize(inv_type: str):
        buckets = {"Not Due": 0, "1-30 Days": 0, "31-60 Days": 0, "60+ Days": 0}
        for inv in invoices:
            if inv.invoice_type != inv_type:
                continue
            due = inv.due_date if inv.due_date.tzinfo else inv.due_date.replace(tzinfo=timezone.utc)
            overdue_days = (now - due).days
            if overdue_days <= 0:
                buckets["Not Due"] += int(inv.total_amount_minor)
            elif overdue_days <= 30:
                buckets["1-30 Days"] += int(inv.total_amount_minor)
            elif overdue_days <= 60:
                buckets["31-60 Days"] += int(inv.total_amount_minor)
            else:
                buckets["60+ Days"] += int(inv.total_amount_minor)
        return [{"bucket": k, "amount": paise_to_rupees(v)} for k, v in buckets.items()]

    return {
        "receivables_aging": _bucketize("receivable"),
        "payables_aging": _bucketize("payable"),
    }


@router.get("/profit-loss")
async def get_business_profit_loss(
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    _require_business_workspace(ctx)
    ws_id = ctx.workspace.id
    sales = (await db.execute(select(BusinessSale).where(BusinessSale.workspace_id == ws_id))).scalars().all()
    invoices = (await db.execute(select(BusinessInvoice).where(BusinessInvoice.workspace_id == ws_id))).scalars().all()
    txs = (
        await db.execute(select(Transaction).where(Transaction.workspace_id == ws_id, Transaction.is_deleted == False))
    ).scalars().all()

    gross_sales_minor = sum(int(s.gross_amount_minor) for s in sales) + sum(
        int(i.subtotal_minor) for i in invoices if i.invoice_type == "receivable" and i.status == "paid"
    )
    gst_collected_minor = sum(int(s.tax_amount_minor) for s in sales) + sum(
        int(i.tax_amount_minor) for i in invoices if i.invoice_type == "receivable" and i.status == "paid"
    )
    cogs_minor = sum(int(s.cogs_minor) for s in sales)
    opex_minor = sum(int(t.amount_minor) for t in txs if t.direction == "debit") + sum(
        int(i.total_amount_minor) for i in invoices if i.invoice_type == "payable"
    )
    gross_profit_minor = gross_sales_minor - cogs_minor
    net_profit_minor = gross_profit_minor - opex_minor
    gross_margin_pct = round((gross_profit_minor / gross_sales_minor) * 100.0, 1) if gross_sales_minor > 0 else 0.0
    net_margin_pct = round((net_profit_minor / gross_sales_minor) * 100.0, 1) if gross_sales_minor > 0 else 0.0

    return {
        "workspace_id": ws_id,
        "gross_sales": paise_to_rupees(gross_sales_minor),
        "gst_collected": paise_to_rupees(gst_collected_minor),
        "cogs": paise_to_rupees(cogs_minor),
        "operating_expenses": paise_to_rupees(opex_minor),
        "gross_profit": paise_to_rupees(gross_profit_minor),
        "net_profit": paise_to_rupees(net_profit_minor),
        "gross_margin_pct": gross_margin_pct,
        "net_margin_pct": net_margin_pct,
    }


@router.get("/cashflow-projection")
async def get_business_cashflow_projection(
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    _require_business_workspace(ctx)
    ws_id = ctx.workspace.id
    accounts = (
        await db.execute(select(Account).where(Account.workspace_id == ws_id, Account.is_active == True))
    ).scalars().all()
    opening_minor = sum(int(a.available_balance_minor) for a in accounts)
    open_invoices = (
        await db.execute(
            select(BusinessInvoice).where(BusinessInvoice.workspace_id == ws_id, BusinessInvoice.status != "paid")
        )
    ).scalars().all()
    now = datetime.now(timezone.utc)

    windows = []
    for days in (30, 60, 90):
        horizon = now + timedelta(days=days)
        inflows = sum(
            int(inv.total_amount_minor)
            for inv in open_invoices
            if inv.invoice_type == "receivable"
            and (inv.due_date if inv.due_date.tzinfo else inv.due_date.replace(tzinfo=timezone.utc)) <= horizon
        )
        outflows = sum(
            int(inv.total_amount_minor)
            for inv in open_invoices
            if inv.invoice_type == "payable"
            and (inv.due_date if inv.due_date.tzinfo else inv.due_date.replace(tzinfo=timezone.utc)) <= horizon
        )
        windows.append(
            {
                "horizon_days": days,
                "opening_balance": paise_to_rupees(opening_minor),
                "expected_inflows": paise_to_rupees(inflows),
                "expected_outflows": paise_to_rupees(outflows),
                "projected_balance": paise_to_rupees(opening_minor + inflows - outflows),
            }
        )
    return windows


@router.get("/export-gst-csv")
async def export_gst_csv(
    period: str = Query("Current"),
    ctx: WorkspaceContext = Depends(get_active_workspace_context),
    db: AsyncSession = Depends(get_db),
):
    _require_business_workspace(ctx)
    invoices = (
        await db.execute(
            select(BusinessInvoice)
            .where(BusinessInvoice.workspace_id == ctx.workspace.id, BusinessInvoice.invoice_type == "receivable")
            .order_by(BusinessInvoice.created_at.desc())
        )
    ).scalars().all()
    parties = (
        await db.execute(select(BusinessParty).where(BusinessParty.workspace_id == ctx.workspace.id))
    ).scalars().all()
    party_map = {p.id: p for p in parties}

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "GSTIN of Recipient",
            "Receiver Name",
            "Invoice Number",
            "Due Date",
            "Invoice Value",
            "Taxable Value",
            "IGST",
            "CGST",
            "SGST",
            "Status",
        ]
    )
    for inv in invoices:
        party = party_map.get(inv.party_id)
        tax_inr = paise_to_rupees(int(inv.tax_amount_minor))
        half_gst = round(tax_inr / 2.0, 2)
        writer.writerow(
            [
                party.gstin if party and party.gstin else "UNREGISTERED",
                party.name if party else "Customer",
                inv.invoice_number,
                inv.due_date.strftime("%Y-%m-%d"),
                paise_to_rupees(int(inv.total_amount_minor)),
                paise_to_rupees(int(inv.subtotal_minor)),
                0.0,
                half_gst,
                half_gst,
                inv.status,
            ]
        )

    return Response(
        content=output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=gst_sales_export_{period}.csv"},
    )
