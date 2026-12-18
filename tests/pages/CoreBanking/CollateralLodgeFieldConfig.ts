export type CollateralFieldKind = 'text' | 'select' | 'radio' | 'checkbox' | 'lookup';

export interface CollateralFieldSpec {
  key: string;
  labels: string[];
  kind?: CollateralFieldKind;
  inputIndex?: number;
  selectIndex?: number;
  candidates?: string[];
}

export interface CollateralTabPlan {
  label: string;
  verificationLabel: string;
  fields: CollateralFieldSpec[];
}

const field = (
  key: string,
  labels: string | string[],
  kind: CollateralFieldKind = 'text',
  options: Pick<CollateralFieldSpec, 'inputIndex' | 'selectIndex' | 'candidates'> = {}
): CollateralFieldSpec => ({
  key,
  labels: Array.isArray(labels) ? labels : [labels],
  kind,
  ...options,
});

export const GENERAL_COLLATERAL_FIELDS: CollateralFieldSpec[] = [
  field('collateralGroup', 'Collateral Group'),
  field('marginPct', ['Margin Pcnt.', 'Margin Pct.', 'Margin Pct']),
  field('debitAccountFee', ['Debit A/c. for Fees', 'Debit A/c for Fees', 'Debit A/c. Fees']),
  field('lastValuationDate', 'Last Valuation Date'),
  field('chargeRegistrationNumber', 'Charge Registration Number'),
  field('loanToValuePercent', ['Loan to Value Pcnt.', 'Loan to Value Pcnt']),
  field('chargeRegistrationDate', 'Charge Registration Date'),
  field('chargeRegistrationType', 'Charge Registration Type', 'select'),
];

const receipt: CollateralFieldSpec[] = [
  field('receiptName', 'Name'),
  field('receiptAddressLine1', 'Address Line 1'),
  field('receiptAddressLine2', 'Address Line 2'),
  field('receiptAddressLine3', 'Address Line 3'),
  field('receiptCity', 'City'),
  field('receiptState', 'State'),
  field('receiptCountry', 'Country'),
  field('receiptPostalCode', 'Postal Code'),
  field('receiptType', 'Receipt Type'),
  field('receiptPaymentType', 'Payment Type'),
  field('receiptAmount', ['Receipt Amt.', 'Receipt Amt']),
  field('receiptPaymentAmount', ['Payment Amt.', 'Payment Amt']),
  field('receiptDueDate', 'Due Date'),
  field('receiptFromDate', 'From Date'),
  field('receiptModeOfPayment', 'Mode of Payment'),
  field('receiptNotes', 'Notes'),
];

const inspection: CollateralFieldSpec[] = [
  field('inspectionType', 'Inspection Type'),
  field('inspectionAddressLine1', 'Address Line 1'),
  field('inspectionAddressLine2', 'Address Line 2'),
  field('inspectionAddressLine3', 'Address Line 3'),
  field('inspectionCity', 'City'),
  field('inspectionState', 'State'),
  field('inspectionCountry', 'Country'),
  field('inspectionPostalCode', 'Postal Code'),
  field('inspectedValue', 'Inspected Value'),
  field('inspectionNotes1', 'Notes 1'),
  field('inspectionNotes2', 'Notes 2'),
];

const insurance: CollateralFieldSpec[] = [
  field('insuranceType', 'Insurance Type'),
  field('insurancePolicyNo', ['Policy No.', 'Policy No']),
  field('insuranceRiskCoverStartDate', 'Risk Cover Start Date'),
  field('insuranceLastPremiumPaidDate', 'Last Premium Paid Date'),
  field('insuranceRiskCoverEndDate', 'Risk Cover End Date'),
  field('insuranceFrequency', 'Frequency', 'select'),
  field('insuranceItemsInsured', 'Items Insured'),
  field('insuranceInsurerDetails', 'Insurer Details'),
  field('insurancePolicyAmt', ['Policy Amt.', 'Policy Amt']),
  field('insurancePremiumAmt', ['Premium Amt.', 'Premium Amt']),
  field('insuranceNotes', 'Notes'),
];

const particulars: CollateralFieldSpec[] = [
  field('withdraw', ['Withdraw', 'Collateral Withdraw'], 'radio'),
  field('natureOfCharge', 'Nature of Charge'),
  field('deriveValue', 'From Derive Value', 'select'),
  field('invoiceValue', 'Invoice Value'),
  field('writtenDownValue', 'Written Down Value', 'text', {
    candidates: ['wrtnValue', 'writtenDownValue', 'clpar.wrtnValue'],
  }),
  field('collateralValue', 'Collateral Value', 'text', {
    candidates: ['coltrlValue', 'collateralValue', 'clpar.coltrlValue'],
  }),
  field('vehicleValue', 'Collateral Value', 'text', {
    candidates: ['coltrlValue', 'vehicleValue', 'clpar.coltrlValue'],
  }),
  field('lodgedDate', 'Lodged Date'),
  field('reviewDate', 'Review Date'),
  field('dueDate', 'Due Date'),
  field('receivedDate', 'Received Date', 'text', {
    candidates: ['recdDate_ui', 'recdDate', 'receivedDate_ui', 'receivedDate'],
  }),
  field('cifId', ['CIF ID', 'CIF']),
  field('particularsNotes', 'Notes', 'text', {
    candidates: ['notes', 'particularsNotes', 'clpar.notes'],
  }),
  field('thirdPartyLienValue', 'Third Party Lien Value', 'text', {
    candidates: ['thirdPtyLienValue', 'thirdPartyLienValue', 'clpar.thirdPtyLienValue'],
  }),
  field('assessedValue', 'Assessed Value'),
  field('marketValue', 'Market Value', 'text', {
    candidates: ['mktValue', 'marketValue', 'clpar.mktValue'],
  }),
  field('apportionedValue', 'Apportioned Value', 'text', {
    candidates: ['apprtndValue', 'apportionedValue', 'clpar.apprtndValue'],
  }),
];

const charge: CollateralFieldSpec[] = [
  field('chargeDetailRegistrationDate', 'Registration Date'),
  field('chargeAddressLine1', 'Address Line 1'),
  field('chargeAddressLine3', 'Address Line 3'),
  field('chargeState', 'State'),
  field('chargeRegistrationAuthority', 'Registration Authority'),
  field('chargeCity', 'City'),
  field('chargeCountry', 'Country'),
  field('chargeAmount', ['Charge Amt.', 'Charge Amt']),
];

export const COLLATERAL_TAB_PLANS: Record<string, CollateralTabPlan[]> = {
  'Immovable Property': [
    { label: 'Receipt and Payment', verificationLabel: 'Name', fields: receipt },
    {
      label: 'Particulars',
      verificationLabel: 'Property Document No.',
      fields: [
        ...particulars,
        field('builtArea', 'Built Area'),
        field('landArea', 'Land Area'),
        field('builderName', 'Builder Name', 'text', {
          candidates: ['bldrName', 'builderName', 'clpar.bldrName'],
        }),
        field('constructionMonth', 'Year of Construction', 'text', {
          inputIndex: 0,
          candidates: ['cnstrnMonth', 'constructionMonth', 'clpar.cnstrnMonth'],
        }),
        field('constructionYear', 'Year of Construction', 'text', {
          inputIndex: 1,
          candidates: ['cnstrnYear', 'constructionYear', 'clpar.cnstrnYear'],
        }),
        field('propertyCity', 'City', 'text', {
          candidates: ['city', 'propertyCity', 'clpar.city'],
        }),
        field('propertyCountry', 'Country', 'text', {
          candidates: ['cntryCode', 'propertyCountry', 'clpar.cntryCode'],
        }),
        field('propertyOwner', 'Property Owner'),
        field('leased', 'Leased', 'radio'),
        field('buildingAgeYears', 'Age of Building', 'text', { inputIndex: 0 }),
        field('buildingAgeMonths', 'Age of Building', 'text', { inputIndex: 1 }),
        field('propertyDocumentNo', ['Property Document No.', 'Property Document No'], 'text', {
          candidates: ['prptyDocumentNo', 'propertyDocumentNo', 'clpar.prptyDocumentNo'],
        }),
        field('addressLine1', 'Address Line 1', 'text', {
          candidates: ['address1', 'addressLine1', 'clpar.address1'],
        }),
        field('propertyState', 'State', 'text', {
          candidates: ['state', 'propertyState', 'clpar.state'],
        }),
      ],
    },
    { label: 'Inspection', verificationLabel: 'Inspection Type', fields: inspection },
    { label: 'Insurance', verificationLabel: 'Insurance Type', fields: insurance },
  ],
  Vehicle: [
    { label: 'Charge', verificationLabel: 'Registration Date', fields: charge },
    { label: 'Receipt and Payment', verificationLabel: 'Name', fields: receipt },
    {
      label: 'Particulars',
      verificationLabel: 'Chassis No.',
      fields: [
        ...particulars,
        field('manufactureMonth', 'Year of Manufacture', 'text', {
          inputIndex: 0,
          candidates: ['manufactureMonth', 'clpar.manufactureMonth'],
        }),
        field('manufactureYear', 'Year of Manufacture', 'text', {
          inputIndex: 1,
          candidates: ['manufactureYear', 'clpar.manufactureYear'],
        }),
        field('vehicleRegistrationNo', ['Registration No.', 'Registration No']),
        field('purchaseDate', 'Purchase Date'),
        field('chassisNumber', ['Chassis No.', 'Chassis No']),
        field('vehicleModel', 'Model'),
        field('registrationOwnerName', 'Registration Owner Name'),
        field('engineNumber', ['Engine No.', 'Engine No']),
      ],
    },
    { label: 'Inspection', verificationLabel: 'Inspection Type', fields: inspection },
    { label: 'Insurance', verificationLabel: 'Insurance Type', fields: insurance },
  ],
  Others: [
    { label: 'Receipt and Payment', verificationLabel: 'Name', fields: receipt },
    { label: 'Particulars', verificationLabel: 'Collateral Value', fields: particulars },
    { label: 'Inspection', verificationLabel: 'Inspection Type', fields: inspection },
    { label: 'Insurance', verificationLabel: 'Insurance Type', fields: insurance },
  ],
  'Life Insurance': [
    { label: 'Receipt and Payment', verificationLabel: 'Name', fields: receipt },
    {
      label: 'Particulars',
      verificationLabel: 'Policy No.',
      fields: [
        ...particulars,
        field('insuranceLastPremiumPaidDate', 'Last Premium Paid Date'),
        field('insuranceRiskCoverEndDate', 'Risk Cover End Date'),
        field('policyNo', ['Policy No.', 'Policy No']),
        field('lifeInsuranceCompanyName', 'Company Name'),
        field('lifeInsuranceAddressLine1', 'Address Line 1'),
        field('lifeInsuranceAddressLine2', 'Address Line 2'),
        field('lifeInsuranceAddressLine3', 'Address Line 3'),
        field('lifeInsuranceCity', 'City'),
        field('lifeInsuranceCountry', 'Country'),
        field('policyAmt', ['Policy Amt.', 'Policy Amt']),
        field('lifeInsurancePremiumAmt', ['Premium Amt.', 'Premium Amt']),
        field('frequencyForStatement', 'Frequency for Statement', 'select'),
        field('surrenderValue', 'Surrender Value'),
      ],
    },
  ],
  Guarantee: [
    { label: 'Receipt and Payment', verificationLabel: 'Name', fields: receipt },
    {
      label: 'Particulars',
      verificationLabel: 'Guarantor ID',
      fields: [
        ...particulars,
        field('guarantorType', 'Guarantor Type', 'radio'),
        field('guarantorId', 'Guarantor ID'),
        field('guaranteeType', 'Guarantee Type', 'lookup', {
          candidates: ['guaranteeType', 'clpar.guaranteeType'],
        }),
        field('guaranteePercent', ['Guarantee Pcnt.', 'Guarantee Pcnt']),
        field('guaranteeAmount', ['Guarantee Amt.', 'Guarantee Amt']),
        field('addressLine1', 'Address Line 1', 'text', {
          candidates: ['address1', 'clpar.address1'],
        }),
        field('guaranteeAddressLine2', 'Address Line 2', 'text', {
          candidates: ['address2', 'clpar.address2'],
        }),
        field('guaranteeCity', 'City', 'text', {
          candidates: ['city', 'clpar.city'],
        }),
        field('guaranteeState', 'State', 'text', {
          candidates: ['state', 'clpar.state'],
        }),
        field('guaranteeCountry', 'Country', 'text', {
          candidates: ['cntryCode', 'clpar.cntryCode'],
        }),
        field('guaranteePostalCode', 'Postal Code', 'text', {
          candidates: ['pinCode', 'clpar.pinCode'],
        }),
      ],
    },
  ],
  'Transactional Accounts': [
    { label: 'Receipt and Payment', verificationLabel: 'Name', fields: receipt },
    {
      label: 'Particulars',
      verificationLabel: 'A/c. ID',
      fields: [
        ...particulars,
        field('accountNumberWithBalance', ['A/c. ID', 'A/c ID', 'Account ID']),
        field('lienAmount', ['Lien Amt.', 'Lien Amt', 'Lien Amount']),
      ],
    },
  ],
  Inventory: [
    { label: 'Net Value', verificationLabel: 'Gross Value', fields: [field('grossValue', 'Gross Value')] },
    {
      label: 'Particulars',
      verificationLabel: 'Frequency for Statement',
      fields: [
        ...particulars,
        field('frequencyForStatement', 'Frequency for Statement', 'select'),
        field('statementDate', 'Date', 'select', { selectIndex: 3 }),
        field('holiday', 'Holiday', 'select', { selectIndex: 4 }),
        field('applyPenaltyInterest', 'Apply Penalty Interest', 'radio'),
      ],
    },
    { label: 'Inspection', verificationLabel: 'Inspection Type', fields: inspection },
    { label: 'Insurance', verificationLabel: 'Insurance Type', fields: insurance },
  ],
  'Mutual Fund': [
    {
      label: 'Particulars',
      verificationLabel: 'No. of Units',
      fields: [
        ...particulars,
        field('unitValue', 'Unit Value'),
        field('fromDistinctiveNo', ['From Distinctive No.', 'From Distinctive No']),
        field('toDistinctiveNo', ['To Distinctive No.', 'To Distinctive No']),
        field('units', ['No. of Units', 'Number of Units']),
        field('distinctiveWithdraw', 'Withdraw', 'radio'),
      ],
    },
    { label: 'Receipt and Payment', verificationLabel: 'Name', fields: receipt },
    {
      label: 'Sales Notes',
      verificationLabel: 'Broker Name',
      fields: [
        field('salesBrokerName', 'Broker Name'),
        field('salesSentForSaleOn', 'Sent for Sale On'),
        field('salesStockExchange', 'Stock Exchange'),
        field('salesExpectedMinimumPrice', ['Expected Min. Price', 'Expected Min Price']),
        field('salesProceedsReceived', 'Sales Proceeds Received'),
        field('salesNotes1', 'Notes 1'),
      ],
    },
  ],
  Deposits: [
    { label: 'Receipt and Payment', verificationLabel: 'Name', fields: receipt },
    {
      label: 'Particulars',
      verificationLabel: 'Deposit A/c. ID',
      fields: [
        ...particulars,
        field('depositAccountId', ['Deposit A/c. ID', 'Deposit A/c ID', 'Deposit Account ID']),
        field('fullBenefit', 'Full Benefit', 'radio'),
        field('lienAmount', ['Lien Amt.', 'Lien Amt', 'Lien Amount']),
      ],
    },
  ],
};
