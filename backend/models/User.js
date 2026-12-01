const mongoose = require('mongoose')
const bcrypt   = require('bcryptjs')

// Scope: Barangay Tawiran, Sta. Cruz, Marinduque only
const MUNICIPALITY = 'Santa Cruz'
const BARANGAY     = 'Tawiran'

// Roles in the system (admin merged into chairperson):
// sk_chairperson — HEAD. Full system control: manages user accounts, oversight,
//                  audit trail, approves finances/programs. (Also acts as "admin".)
// sk_secretary   — announcements, meetings, minutes, documents
// sk_treasurer   — budget, funds, expenses, financial records
// sk_kagawad     — committee work: records attendance, views all SK
// kabataan       — KK members, self-register, participate
// 'admin' is kept ONLY for backward-compatibility with any legacy seeded account;
// new deployments use sk_chairperson as the top role.
const ROLES = [
  'admin',            // legacy — treated the same as sk_chairperson
  'sk_chairperson',
  'sk_secretary',
  'sk_treasurer',
  'sk_kagawad',
  'kabataan',
  'system_admin',     // technical administrator (accounts, terms, handover, audit); not an SK position
]


const UserSchema = new mongoose.Schema({
  firstName: { type:String, required:[true,'First name is required'], trim:true },
  lastName:  { type:String, required:[true,'Last name is required'],  trim:true },
  middleName:{ type:String, trim:true, default:'', maxlength:60 },   // optional (compound name)
  suffix:    { type:String, trim:true, default:'', enum:['', 'Jr.', 'Sr.', 'II', 'III', 'IV', 'V'] },
  email: {
    type:      String,
    required:  [true,'Email is required'],
    unique:    true,
    lowercase: true,
    trim:      true,
    match:     [/^\S+@\S+\.\S+$/, 'Please enter a valid email'],
  },
  password: {
    type:      String,
    required:  [true,'Password is required'],
    minlength: [12,'Password must be at least 12 characters'],
    select:    false,
  },
  role: {
    type:    String,
    enum:    ROLES,
    default: 'kabataan',
  },

  // Scope — fixed to Tawiran, Sta. Cruz
  municipality: { type:String, default: MUNICIPALITY },
  barangay:     { type:String, default: BARANGAY },

  // SK-specific
  position:      { type:String, trim:true, default:'' },  // committee / assigned role
  // SK officials: the years of their term (e.g. 2023–2026). After termEnd they show as "Term ended".
  termStart:     { type:Number, default:null, min:1990, max:2100 },
  termEnd:       { type:Number, default:null, min:1990, max:2100 },
  // KK members' character avatar (config/gamification.js): the parts and colours they chose,
  // and the parts they bought with points
  avatar: {
    skin:      { type:String, default:'' },
    hair:      { type:String, default:'' },
    hairColor: { type:String, default:'' },
    eyes:      { type:String, default:'' },
    eyebrows:  { type:String, default:'' },
    mouth:     { type:String, default:'' },
    top:       { type:String, default:'' },
    topColor:  { type:String, default:'' },
    graphic:   { type:String, default:'' },
    accessory: { type:String, default:'' },
    facialHair:{ type:String, default:'' },
    hatColor:  { type:String, default:'' },
    bg:        { type:String, default:'' },
    owned:     [{ type:String }],
  },
  contactNumber: { type:String, trim:true, default:'' },
  showContact:   { type:Boolean, default:true }, // officials: show email/phone in the kabataan directory
  photo:         { type:String, default:'' },
  address:       { type:String, trim:true, default:'' },
  purok:         { type:String, trim:true, default:'' },   // residency within Tawiran

  // ── Demographics (kabataan) ──
  sex:         { type:String, enum:['Male','Female','Prefer not to say',''], default:'' },
  isPWD:       { type:Boolean, default:false },
  birthDate:   { type:Date },
  civilStatus: { type:String, enum:['Single','Married','Widowed','Separated',''], default:'' },
  // Verification: a photo of a valid ID or proof of residency the chairperson reviews
  idPhoto:       { type:String, default:'' },
  // Removed by the SK Chairperson → Archive (restorable). Archived accounts can't sign in.
  passwordChangedAt: { type:Date, default:null }, // tokens issued earlier are refused
  archivedAt:    { type:Date, default:null, index:true },
  archivedBy:    { type:mongoose.Schema.Types.ObjectId, ref:'User', default:null },
  archiveReason: { type:String, default:'', trim:true, maxlength:300 },
  archivedWasActive: { type:Boolean, default:true },   // LEGACY public Cloudinary URL — cleared by scripts/migrate-private-ids.js
  // Private (authenticated) Cloudinary asset. Never sent to clients; served only
  // through the permission-checked /id-document endpoints.
  idDocument: {
    type: new mongoose.Schema({
      publicId:     String,
      resourceType: String,
      format:       String,
    }, { _id:false }),
    select: false,
    default: undefined,
  },
  idType:        { type:String, trim:true, maxlength:80, default:'' }, // e.g. "School ID" or any ID the member has
  idSubmittedAt: { type:Date, default:null },
  idVerified:    { type:Boolean, default:false },// chairperson confirms residency
  idVerifiedBy:  { type:mongoose.Schema.Types.ObjectId, ref:'User', default:null },
  idVerifiedAt:  { type:Date, default:null },

  // Status
  isActive:   { type:Boolean, default:true },
  isVerified: { type:Boolean, default:false },   // email verified

  // Email verification code
  verificationCode:    { type:String, select:false },
  verificationExpires: { type:Date,   select:false },
  verificationSentAt:  { type:Date,   select:false },   // last time a code email was sent (resend throttle)
  // Password reset code
  resetCode:    { type:String, select:false },
  resetExpires: { type:Date,   select:false },
  resetSentAt:  { type:Date,   select:false },
  // Wrong guesses against the current code — the code is discarded after OTP_MAX_ATTEMPTS
  verificationAttempts: { type:Number, default:0, select:false },
  resetAttempts:        { type:Number, default:0, select:false },
  // Email change: the new address only replaces `email` after its code is confirmed
  pendingEmail:        { type:String, lowercase:true, trim:true, default:'' },
  emailChangeCode:     { type:String, select:false },
  emailChangeExpires:  { type:Date,   select:false },
  emailChangeAttempts: { type:Number, default:0, select:false },

  // Points — kabataan participation
  points: { type:Number, default:0 },

}, { timestamps:true })

// Virtual: age from birthDate
UserSchema.virtual('age').get(function() {
  if (!this.birthDate) return null
  const diff = Date.now() - this.birthDate.getTime()
  return Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000))
})
UserSchema.set('toJSON',   { virtuals:true })
UserSchema.set('toObject', { virtuals:true })

// Hash password before save
UserSchema.pre('save', async function() {
  if (!this.isModified('password')) return
  // Sessions (tokens) issued before this moment stop working (middleware/authMiddleware.js).
  // One second back, so the fresh token handed out right after the change stays valid.
  if (!this.isNew) this.passwordChangedAt = new Date(Date.now() - 1000)
  const salt    = await bcrypt.genSalt(10)
  this.password = await bcrypt.hash(this.password, salt)
})

// Compare password — guard against a missing hash so login never 500s
UserSchema.methods.matchPassword = async function(entered) {
  if (!this.password || !entered) return false
  return await bcrypt.compare(entered, this.password)
}

// Chairperson holds the old admin powers too
UserSchema.methods.isSKOfficial = function() {
  return ['sk_chairperson','sk_secretary','sk_treasurer','sk_kagawad'].includes(this.role)
}
UserSchema.methods.isHead = function() {
  return ['sk_chairperson','admin'].includes(this.role)
}

UserSchema.statics.ROLES            = ROLES
UserSchema.statics.MUNICIPALITY     = MUNICIPALITY
UserSchema.statics.BARANGAY         = BARANGAY

// Who created / last changed each record (stamped from the signed-in user)
UserSchema.plugin(require('../utils/auditFields').auditFields)

module.exports = mongoose.model('User', UserSchema)