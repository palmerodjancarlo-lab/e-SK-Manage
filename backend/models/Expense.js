// models/Expense.js
const mongoose = require('mongoose')
const { statusHistoryField } = require('../utils/moneyHistory')

const expenseSchema = new mongoose.Schema({
  title:       { type:String, required:[true,'Expense title is required'], trim:true },
  description: { type:String, trim:true, default:'' },

  category: {
    type: String,
    enum: ['supplies','food','transportation','equipment','venue','printing','honorarium','other'],
    default: 'other',
  },

  amount: {
    type:     Number,
    set: require('../utils/money').round, // whole centavos (audit F-20)
    required: [true,'Amount is required'],
    min:      [0.01, 'Amount must be greater than 0'],
  },

  // Itemized breakdown (from a scanned/uploaded receipt or manual entry)
  items: [{
    description: { type:String, trim:true, default:'' },
    quantity:    { type:Number, default:1 },
    amount:      { type:Number, required:true, min:0, set: require('../utils/money').round },
    category:    { type:String, default:'other' },
  }],

  // Receipt / document details
  receiptNumber: { type:String, trim:true, default:'' },
  receiptPhoto:  { type:String, default:'' }, // Cloudinary URL of the receipt/document
  receiptDate:   { type:Date, default:Date.now },
  vendor:        { type:String, trim:true, default:'' },

  dateSpent: {
    type:     Date,
    required: [true,'Date spent is required'],
    default:  Date.now,
  },

  // Object of expenditure (account title/code from config/budget.js ACCOUNTS) and its class.
  // The class decides which part of the PPA's appropriation (PS / MOOE / CO) it is charged to.
  objectCode:  { type:String, default:'' },
  budgetClass: { type:String, enum:['', 'ps', 'mooe', 'co'], default:'' },

  activity: { type:mongoose.Schema.Types.ObjectId, ref:'Activity', default:null },
  project:  { type:mongoose.Schema.Types.ObjectId, ref:'Project',  default:null },
  program:  { type:mongoose.Schema.Types.ObjectId, ref:'Program',  default:null },

  status: {
    type:    String,
    enum:    ['pending','approved','rejected','voided'],
    default: 'pending',
  },

  recordedBy: { type:mongoose.Schema.Types.ObjectId, ref:'User', required: true },
  approvedBy: { type:mongoose.Schema.Types.ObjectId, ref:'User', default:null },
  approvedAt: { type:Date, default:null },
  rejectedBy:      { type:mongoose.Schema.Types.ObjectId, ref:'User', default:null },
  rejectedAt:      { type:Date, default:null },
  rejectionReason: { type:String, default:'' },

  isVoided:   { type:Boolean, default:false },
  voidReason: { type:String,  default:'' },
  voidedBy:   { type:mongoose.Schema.Types.ObjectId, ref:'User', default:null },
  voidedAt:   { type:Date, default:null },

  // How this expense was created — for the transparency trail
  source: { type:String, enum:['manual','scanned'], default:'manual' },

  notes: { type:String, default:'' },

  // Disbursements (audit F-06; JMC No. 1 s. 2025 §4.3.5.3: every payment out of the SK fund is made
  // through a Disbursement Voucher). An approved expense is an obligation; the money leaves when it is
  // paid, in one or more payments. A wrong payment is voided with a reason and kept.
  // paymentTracked: set on expenses recorded from Phase 5 on. Older approved expenses (no field)
  // count as paid, as the balance always treated them.
  paymentTracked: { type:Boolean },
  payments: [{
    dvNumber:  { type:String, required:true, trim:true, maxlength:40 },   // Disbursement Voucher No.
    date:      { type:Date, required:true },
    amount:    { type:Number, required:true, min:0.01, set: require('../utils/money').round },
    mode:      { type:String, enum:['cash', 'check', 'transfer'], required:true },
    reference: { type:String, trim:true, default:'', maxlength:60 },      // check No. / transfer reference
    payee:     { type:String, trim:true, default:'', maxlength:120 },
    note:      { type:String, trim:true, default:'', maxlength:300 },
    paidBy:    { type:mongoose.Schema.Types.ObjectId, ref:'User', required:true },
    at:        { type:Date, default:Date.now },
    voided:    { type:Boolean, default:false },
    voidReason:{ type:String, default:'' },
    voidedBy:  { type:mongoose.Schema.Types.ObjectId, ref:'User', default:null },
    voidedAt:  { type:Date, default:null },
  }],

  // Every step of the record (recorded, approved, voided, restored…), never cleared (utils/moneyHistory.js)
  statusHistory: statusHistoryField,

  editHistory: [{
    editedBy:  { type:mongoose.Schema.Types.ObjectId, ref:'User' },
    editedAt:  { type:Date, default:Date.now },
    oldValues: { type:mongoose.Schema.Types.Mixed },
    changes:   { type:String },
  }],
}, { timestamps:true })

// Who created / last changed each record (stamped from the signed-in user)
expenseSchema.plugin(require('../utils/auditFields').auditFields)

module.exports = mongoose.model('Expense', expenseSchema)