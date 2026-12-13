const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return `${TENS[tens]} ${ONES[ones]}`.trim();
}

function threeDigits(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rem = n % 100;
  const parts: string[] = [];
  if (hundreds) parts.push(`${ONES[hundreds]} Hundred`);
  if (rem) parts.push(twoDigits(rem));
  return parts.join(' ');
}

function integerToWords(n: number): string {
  if (n === 0) return 'Zero';
  const parts: string[] = [];

  const crore = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  if (crore) parts.push(`${integerToWords(crore)} Crore`);

  const lakh = Math.floor(n / 100_000);
  n %= 100_000;
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);

  const thousand = Math.floor(n / 1_000);
  n %= 1_000;
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);

  if (n) parts.push(threeDigits(n));
  return parts.join(' ');
}

export function amountToWords(amount: number, currency = 'Taka', subunit = 'Paisa'): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    return `Zero ${currency} Only`;
  }
  const cents = Math.round(Math.abs(amount) * 100);
  const whole = Math.floor(cents / 100);
  const fraction = cents % 100;

  const parts: string[] = [];
  if (whole > 0) parts.push(`${integerToWords(whole)} ${currency}`);
  if (fraction > 0) {
    parts.push(parts.length ? `and ${integerToWords(fraction)} ${subunit}` : `${integerToWords(fraction)} ${subunit}`);
  }
  return `${parts.join(' ')} Only`;
}
