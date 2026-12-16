export const NEXABANK_INSTITUTION = {
  legalName: 'NexaBank India Ltd.',
  registeredOffice: 'Maker Chambers VI, Nariman Point, Mumbai, Maharashtra 400021',
  defaultBranch: 'Nariman Point Flagship Branch, Mumbai',
  onboardingBranch: 'Bandra Kurla Complex (BKC) Branch, Mumbai',
  defaultIfsc: 'NEXA0001042',
  defaultMicr: '400240002',
  tollFree: '1800-266-0192',
  grievanceEmail: 'grievance@nexabank.in',
  supportHours: 'Mon–Sat, 9:30 AM – 6:00 PM IST',
} as const;

const IFSC_BANK_PREFIX_MAP: Record<string, string> = {
  NEXA: 'NexaBank India Ltd.',
  SBIN: 'State Bank of India',
  HDFC: 'HDFC Bank',
  ICIC: 'ICICI Bank',
  UTIB: 'Axis Bank',
  KKBK: 'Kotak Mahindra Bank',
  PUNB: 'Punjab National Bank',
  BARB: 'Bank of Baroda',
  CNRB: 'Canara Bank',
  UBIN: 'Union Bank of India',
  INDB: 'IndusInd Bank',
  IDFB: 'IDFC FIRST Bank',
  YESB: 'Yes Bank',
  FDRL: 'Federal Bank',
  RATN: 'RBL Bank',
  MAHB: 'Bank of Maharashtra',
  IOBA: 'Indian Overseas Bank',
  IDIB: 'Indian Bank',
  BKID: 'Bank of India',
  CBIN: 'Central Bank of India',
  AIRP: 'Airtel Payments Bank',
  PYTM: 'Paytm Payments Bank',
};

export function lookupIndianBankByIfsc(ifsc: string): string | null {
  const prefix = ifsc.trim().toUpperCase().slice(0, 4);
  if (prefix.length < 4) return null;
  return IFSC_BANK_PREFIX_MAP[prefix] ?? null;
}
