"""Mixins cho ModuleVoucherRepository (chia nhỏ theo domain nghiệp vụ)."""

from app.repositories.modules.gl_reports import GlReportMixin
from app.repositories.modules.partner_debt import PartnerDebtReportMixin
from app.repositories.modules.validation import ModuleVoucherValidationMixin
from app.repositories.modules.voucher_mutations import ModuleVoucherMutationMixin
from app.repositories.modules.voucher_queries import ModuleVoucherQueryMixin

__all__ = [
    "GlReportMixin",
    "ModuleVoucherMutationMixin",
    "ModuleVoucherQueryMixin",
    "ModuleVoucherValidationMixin",
    "PartnerDebtReportMixin",
]
