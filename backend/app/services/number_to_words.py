from decimal import Decimal, ROUND_HALF_UP

_ONES = [
    "",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
    "Ten",
    "Eleven",
    "Twelve",
    "Thirteen",
    "Fourteen",
    "Fifteen",
    "Sixteen",
    "Seventeen",
    "Eighteen",
    "Nineteen",
]

_TENS = [
    "",
    "",
    "Twenty",
    "Thirty",
    "Forty",
    "Fifty",
    "Sixty",
    "Seventy",
    "Eighty",
    "Ninety",
]


def _two_digits(n: int) -> str:
    if n < 20:
        return _ONES[n]
    tens, ones = divmod(n, 10)
    return f"{_TENS[tens]} {_ONES[ones]}".strip()


def _three_digits(n: int) -> str:
    hundreds, rem = divmod(n, 100)
    parts = []
    if hundreds:
        parts.append(f"{_ONES[hundreds]} Hundred")
    if rem:
        parts.append(_two_digits(rem))
    return " ".join(parts)


def integer_to_words(n: int) -> str:
    """Convert a non-negative integer into South Asian / English numbering words (Crore/Lakh/Thousand)."""
    if n == 0:
        return "Zero"

    parts = []
    crore, n = divmod(n, 10_000_000)
    if crore:
        parts.append(f"{integer_to_words(crore)} Crore")

    lakh, n = divmod(n, 100_000)
    if lakh:
        parts.append(f"{_two_digits(lakh)} Lakh")

    thousand, n = divmod(n, 1_000)
    if thousand:
        parts.append(f"{_two_digits(thousand)} Thousand")

    if n:
        parts.append(_three_digits(n))

    return " ".join(parts)


def amount_to_words(amount: float | Decimal, currency: str = "Taka", subunit: str = "Paisa") -> str:
    """Convert a monetary amount to a formatted phrase such as 'Seven Hundred Seventy Taka Only'."""
    quantized = Decimal(str(amount)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    if quantized < 0:
        quantized = abs(quantized)

    whole = int(quantized)
    fraction = int((quantized - whole) * 100)

    if whole == 0 and fraction == 0:
        return f"Zero {currency} Only"

    parts = []
    if whole > 0:
        parts.append(f"{integer_to_words(whole)} {currency}")
    if fraction > 0:
        if parts:
            parts.append(f"and {integer_to_words(fraction)} {subunit}")
        else:
            parts.append(f"{integer_to_words(fraction)} {subunit}")

    return f"{' '.join(parts)} Only"
