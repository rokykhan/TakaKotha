const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

export const toEnglishDigits = (text: string) =>
  text.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
