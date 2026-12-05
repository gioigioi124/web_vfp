from typing import List, Optional
from pydantic import BaseModel

class CustomerDebtSummary(BaseModel):
    ma_dt: str
    ten_dt: Optional[str] = ""
    tk: str = "131"
    du_no: float = 0.0
    du_co: float = 0.0
    du_no_nt: float = 0.0
    du_co_nt: float = 0.0
    du_cuoi: float = 0.0
    du_cuoi_kiem_tra: Optional[float] = None
    gioi_han: float = 0.0
    toi_han: float = 0.0
    is_over_limit: bool = False
    is_near_limit: bool = False
    status_message: str = "Trong hạn mức"
    ma_nh_dt: str = ""
    ten_nh_dt: str = ""
    is_group_limit: bool = False

class DebtTransaction(BaseModel):
    ngay_ct: str
    so_ct: str
    dien_giai: Optional[str] = ""
    ps_no: float = 0.0
    ps_co: float = 0.0
    ps_no_nt: float = 0.0
    ps_co_nt: float = 0.0

class DebtDetailResponse(BaseModel):
    ma_dt: str
    ten_dt: Optional[str] = ""
    stt: Optional[str] = ""
    so_ct: Optional[str] = ""
    ngay_ct: Optional[str] = ""
    tong_no: float = 0.0
    da_thanh_toan: float = 0.0
    con_lai: float = 0.0
    transactions: List[DebtTransaction] = []

class DebtLedgerEntry(BaseModel):
    stt: Optional[str] = ""
    ma_ct: str = ""
    ngay_ct: str = ""
    so_ct: str = ""
    dien_giai: str = ""
    ps_tang: float = 0.0
    ps_giam: float = 0.0
    luy_ke: float = 0.0

class DebtLedgerResponse(BaseModel):
    ma_dt: str = ""
    ten_dt: Optional[str] = ""
    gioi_han: float = 0.0
    tk: str = "131"
    ngay_bd: str = ""
    ngay_kt: str = ""
    du_dau: float = 0.0
    du_dau_tang: float = 0.0
    du_dau_giam: float = 0.0
    tong_ps_tang: float = 0.0
    tong_ps_giam: float = 0.0
    du_cuoi: float = 0.0
    du_cuoi_tang: float = 0.0
    du_cuoi_giam: float = 0.0
    entries: List[DebtLedgerEntry] = []


class DebtReconciliationItem(BaseModel):
    stt0: str = ""
    ma_vt: str = ""
    ten_vt: str = ""
    dvt: str = ""
    so_tam: float = 0.0
    he_so8: float = 1.0
    so_luong: float = 0.0
    don_gia: float = 0.0
    thanh_tien: float = 0.0
    chiet_khau: float = 0.0
    don_gia_goc: float = 0.0
    tien_ck: float = 0.0


class DebtReconciliationEntry(DebtLedgerEntry):
    items: List[DebtReconciliationItem] = []


class DebtReconciliationResponse(BaseModel):
    ma_dt: str = ""
    ten_dt: Optional[str] = ""
    gioi_han: float = 0.0
    tk: str = "131"
    ngay_bd: str = ""
    ngay_kt: str = ""
    du_dau: float = 0.0
    du_dau_tang: float = 0.0
    du_dau_giam: float = 0.0
    tong_ps_tang: float = 0.0
    tong_ps_giam: float = 0.0
    du_cuoi: float = 0.0
    du_cuoi_tang: float = 0.0
    du_cuoi_giam: float = 0.0
    entries: List[DebtReconciliationEntry] = []
