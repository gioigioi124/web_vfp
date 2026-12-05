"""Tiện ích xử lý SQL an toàn dùng chung cho các repository."""


def escape_sql_like(value: str) -> str:
    """Escape ký tự đặc biệt trong mẫu SQL Server LIKE với ESCAPE '\\'."""
    return (
        str(value)
        .replace("\\", "\\\\")
        .replace("%", "\\%")
        .replace("_", "\\_")
        .replace("[", "\\[")
    )
