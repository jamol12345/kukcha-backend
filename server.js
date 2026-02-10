// ============================================
// MVP Lead Management System - Express Server
// ============================================

if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config();
}

const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const XLSX = require('xlsx-js-style');

const app = express();

// ============================================
// MIDDLEWARE
// ============================================

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const ALLOWED_ORIGINS = [
  'https://kokcha-doors.netlify.app',
  'https://mvp-nu-swart-38.vercel.app'
];

app.use(cors({
  origin: (origin, cb) => {
    if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
    cb(null, false);
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

// ============================================
// MONGODB CONNECTION
// ============================================

const MONGODB_URI = process.env.MONGODB_URI;
if (MONGODB_URI) {
  mongoose.connect(MONGODB_URI).catch((err) => {
    console.error('❌ MongoDB connection error:', err.message);
  });
}

// ============================================
// HEALTH CHECK
// ============================================

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// ============================================
// MONGOOSE SCHEMA
// ============================================

const PRIORITY_OPTIONS = ['Quality', 'Design', 'Production Time', 'Price', 'Warranty'];
const LABEL_OPTIONS = ['New Client', 'Call Back', 'Successful', 'Rejected'];
const SOURCE_OPTIONS = ['instagram', 'telegram', 'word_of_mouth', 'website'];

const leadSchema = new mongoose.Schema({
  name: {
    type: String,
    default: ''
  },
  surname: {
    type: String,
    default: ''
  },
  fullName: {
    type: String,
    default: ''
  },
  doorType: {
    type: String,
    default: ''
  },
  measurements: {
    type: String,
    default: ''
  },
  phoneNumber: {
    type: String,
    required: true
  },
  priorities: {
    type: [String],
    default: []
  },
  label: {
    type: String,
    enum: LABEL_OPTIONS,
    default: 'New Client'
  },
  source: {
    type: String,
    enum: SOURCE_OPTIONS,
    default: 'website'
  },
  language: {
    type: String,
    enum: ['ru', 'uz'],
    default: 'ru'
  },
  closedBy: {
    type: String,
    default: ''
  },
  closedAt: {
    type: Date
  },
  lastEditedBy: {
    type: String,
    default: ''
  },
  commentUpdatedAt: {
    type: Date
  },
  status: {
    type: String,
    enum: ['new', 'done', 'archived'],
    default: 'new'
  },
  comment: {
    type: String,
    default: ''
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// Index createdAt for efficient polling by timestamp
leadSchema.index({ createdAt: 1 });
// Index closedAt for archive date filtering
leadSchema.index({ closedAt: 1 });

// Update updatedAt before saving
leadSchema.pre('save', function(next) {
  this.updatedAt = Date.now();
  next();
});

// Mongoose model: 'Lead' -> MongoDB collection: 'leads' (lowercase, pluralized)
// Database: Extracted from MONGODB_URI (e.g., 'leads' or default database)
// Collection: 'leads' (Mongoose automatically pluralizes model name)
// To check data manually: Open MongoDB Compass, connect to your cluster,
// navigate to the database (from connection string), find 'leads' collection
const Lead = mongoose.model('Lead', leadSchema);

// ============================================
// PRIORITIES HELPERS
// ============================================

function sanitizePriorities(input) {
  if (!Array.isArray(input)) return [];
  const filtered = input
    .map(item => String(item).trim())
    .filter(item => PRIORITY_OPTIONS.includes(item));
  const unique = [];
  filtered.forEach(item => {
    if (!unique.includes(item)) unique.push(item);
  });
  return unique.slice(0, 2);
}

function sanitizeSource(input) {
  if (!input) return '';
  const value = String(input).trim();
  return SOURCE_OPTIONS.includes(value) ? value : '';
}

function sanitizeLanguage(input) {
  if (!input) return 'ru';
  const value = String(input).trim();
  return value === 'ru' || value === 'uz' ? value : 'ru';
}

// ============================================
// AUTHENTICATION & ROLES
// ============================================

const JWT_SECRET = process.env.JWT_SECRET || '';
const MANAGER_TOKEN = process.env.MANAGER_TOKEN || '';
const CALL_MANAGER_TOKEN = process.env.CALL_MANAGER_TOKEN || '';

// Middleware: verify JWT and attach user (role) to request
const authenticateAdmin = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return res.status(401).json({ error: 'Unauthorized: No token provided' });
  }
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader;
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (!decoded.role || !['manager', 'call_manager'].includes(decoded.role)) {
      return res.status(401).json({ error: 'Unauthorized: Invalid token' });
    }
    req.user = { role: decoded.role };
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

// Middleware: require manager role (403 if not manager)
const requireManager = (req, res, next) => {
  if (req.user && req.user.role === 'manager') {
    return next();
  }
  return res.status(403).json({ error: 'Forbidden: Manager access required' });
};

// ============================================
// PUBLIC API ENDPOINTS
// ============================================

// POST /api/leads - Public endpoint to submit lead form
app.post('/api/leads', async (req, res) => {
  try {
    const { fullName, doorType, measurements, phoneNumber, priorities, language } = req.body;

    if (!fullName || !doorType || !measurements || !phoneNumber) {
      return res.status(400).json({
        error: 'Missing required fields: fullName, doorType, measurements, phoneNumber'
      });
    }

    const prioritiesArray = sanitizePriorities(priorities);

    const languageValue = sanitizeLanguage(language);

    const leadData = {
      fullName: fullName.trim(),
      doorType: doorType.trim(),
      measurements: measurements.trim(),
      phoneNumber: phoneNumber.trim(),
      priorities: prioritiesArray,
      name: '',
      surname: '',
      status: 'new',
      label: 'New Client',
      source: 'website',
      language: languageValue,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    const lead = new Lead(leadData);
    await lead.save();
    console.log(`✅ [MONGODB] Lead submitted: ${lead.fullName}`);

    res.status(201).json({
      success: true,
      message: 'Lead submitted successfully'
    });
  } catch (error) {
    console.error('❌ [ERROR] Error processing lead request:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ============================================
// ADMIN API ENDPOINTS
// ============================================

// POST /api/admin/login - Admin login endpoint (returns JWT with role)
app.post('/api/admin/login', (req, res) => {
  const { token } = req.body;
  if (!token) {
    return res.status(400).json({ error: 'Token is required' });
  }
  const trimmed = token.trim();
  let role = null;
  if (MANAGER_TOKEN && trimmed === MANAGER_TOKEN) {
    role = 'manager';
  } else if (CALL_MANAGER_TOKEN && trimmed === CALL_MANAGER_TOKEN) {
    role = 'call_manager';
  }
  if (!role) {
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
  const jwtToken = jwt.sign(
    { role },
    JWT_SECRET,
    { algorithm: 'HS256' }
  );
  res.json({
    success: true,
    message: 'Login successful',
    token: jwtToken,
    role
  });
});

// POST /api/admin/leads - Add client manually (Manager only)
app.post('/api/admin/leads', authenticateAdmin, requireManager, async (req, res) => {
  try {
    const { fullName, doorType, measurements, phoneNumber, priorities, source } = req.body;
    if (!fullName || !doorType || !measurements || !phoneNumber) {
      return res.status(400).json({
        error: 'Missing required fields: fullName, doorType, measurements, phoneNumber'
      });
    }
    const sourceValue = sanitizeSource(source);
    if (!sourceValue || sourceValue === 'website') {
      return res.status(400).json({ error: 'Source is required' });
    }
    const prioritiesArray = sanitizePriorities(priorities);
    const lead = new Lead({
      fullName: fullName.trim(),
      doorType: doorType.trim(),
      measurements: measurements.trim(),
      phoneNumber: phoneNumber.trim(),
      priorities: prioritiesArray,
      name: '',
      surname: '',
      status: 'new',
      label: 'New Client',
      source: sourceValue
    });
    await lead.save();
    console.log(`✅ [MONGODB] Lead added by manager: ${lead.fullName}`);
    res.status(201).json({ success: true, message: 'Client added', lead });
  } catch (error) {
    console.error('❌ [ERROR] Error adding lead:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/admin/leads - Get all leads with status "new" (Protected)
// Query: page (default 1), pageSize (default 10), q (search: name/phone)
app.get('/api/admin/leads', authenticateAdmin, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const pageSize = Math.min(50, Math.max(5, parseInt(req.query.pageSize, 10) || 10));
    const skip = (page - 1) * pageSize;
    const q = (req.query.q || '').trim();

    const filter = { status: 'new' };
    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      filter.$or = [
        { fullName: regex },
        { name: regex },
        { surname: regex },
        { phoneNumber: regex }
      ];
    }

    const [leads, total] = await Promise.all([
      Lead.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(pageSize)
        .select('name surname fullName doorType measurements phoneNumber priorities label source createdAt _id')
        .lean(),
      Lead.countDocuments(filter)
    ]);

    res.json({
      success: true,
      leads,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize) || 1
      }
    });
  } catch (error) {
    console.error('Error fetching leads:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// POST /api/admin/leads/:id/done - Mark lead as done with comment (Protected)
app.post('/api/admin/leads/:id/done', authenticateAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { comment, label } = req.body;
    const trimmedLabel = label ? String(label).trim() : '';
    if (!LABEL_OPTIONS.includes(trimmedLabel) || trimmedLabel === 'New Client') {
      return res.status(400).json({ error: 'Label is required' });
    }

    const lead = await Lead.findById(id);

    if (!lead) {
      return res.status(404).json({ error: 'Lead not found' });
    }

    // Update lead status and comment
    lead.status = 'done';
    lead.closedBy = req.user.role;
    lead.closedAt = new Date();
    lead.label = trimmedLabel;
    lead.updatedAt = new Date();
    if (comment) {
      lead.comment = comment.trim();
      lead.commentUpdatedAt = new Date();
      lead.lastEditedBy = req.user.role;
    }

    // Save to MongoDB - this is immediate (not queued) for admin actions
    await lead.save();
    console.log(`✅ [MONGODB] Lead ${id} marked as done and saved to database`);

    res.json({ 
      success: true, 
      message: 'Lead marked as done',
      lead 
    });
  } catch (error) {
    console.error('❌ [ERROR] Error updating lead:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/admin/leads/:id/not - Archive lead (Protected)
app.post('/api/admin/leads/:id/not', authenticateAdmin, async (req, res) => {
  try {
    const { id } = req.params;

    const lead = await Lead.findById(id);

    if (!lead) {
      return res.status(404).json({ error: 'Lead not found' });
    }

    // Update lead status to archived
    lead.status = 'archived';
    lead.closedBy = req.user.role;
    lead.closedAt = new Date();
    lead.label = 'Rejected';
    lead.updatedAt = new Date();
    
    // Save to MongoDB - this is immediate (not queued) for admin actions
    await lead.save();
    console.log(`✅ [MONGODB] Lead ${id} archived and saved to database`);

    res.json({ 
      success: true, 
      message: 'Lead archived',
      lead 
    });
  } catch (error) {
    console.error('❌ [ERROR] Error archiving lead:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/admin/done-calls - Get archive leads (Protected)
// Query: page, pageSize, from, to, dateFilterEnabled, q (search), label
app.get('/api/admin/done-calls', authenticateAdmin, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const pageSize = Math.min(50, Math.max(5, parseInt(req.query.pageSize, 10) || 10));
    const skip = (page - 1) * pageSize;
    const q = (req.query.q || '').trim();
    const dateFilterEnabled = req.query.dateFilterEnabled === 'true' || req.query.dateFilterEnabled === true;
    const fromStr = req.query.from;
    const toStr = req.query.to;

    const filter = { status: { $in: ['done', 'archived'] } };
    const label = req.query.label;
    if (label && LABEL_OPTIONS.includes(label)) {
      filter.label = label;
    }

    // Date filter: closedAt within range
    if (dateFilterEnabled && fromStr && toStr) {
      const fromDate = new Date(fromStr);
      const toDate = new Date(toStr);
      if (!isNaN(fromDate.getTime()) && !isNaN(toDate.getTime())) {
        const start = new Date(fromDate);
        start.setHours(0, 0, 0, 0);
        const end = new Date(toDate);
        end.setHours(23, 59, 59, 999);
        filter.closedAt = { $gte: start, $lte: end };
      }
    }

    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      filter.$or = [
        { fullName: regex },
        { name: regex },
        { surname: regex },
        { phoneNumber: regex }
      ];
    }

    const [leads, total] = await Promise.all([
      Lead.find(filter)
        .sort({ closedAt: -1, updatedAt: -1 })
        .skip(skip)
        .limit(pageSize)
        .select('name surname fullName doorType measurements phoneNumber priorities comment createdAt updatedAt closedBy closedAt label source lastEditedBy commentUpdatedAt status _id')
        .lean(),
      Lead.countDocuments(filter)
    ]);

    res.json({
      success: true,
      leads,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize) || 1
      }
    });
  } catch (error) {
    console.error('❌ [ERROR] Error fetching done-calls:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Helper: build archive filter from query params (same as done-calls)
function buildArchiveFilter(req) {
  const q = (req.query.q || '').trim();
  const dateFilterEnabled = req.query.dateFilterEnabled === 'true' || req.query.dateFilterEnabled === true;
  const fromStr = req.query.from;
  const toStr = req.query.to;
  const label = req.query.label;

  const filter = { status: { $in: ['done', 'archived'] } };
  if (label && LABEL_OPTIONS.includes(label)) {
    filter.label = label;
  }
  if (dateFilterEnabled && fromStr && toStr) {
    const fromDate = new Date(fromStr);
    const toDate = new Date(toStr);
    if (!isNaN(fromDate.getTime()) && !isNaN(toDate.getTime())) {
      const start = new Date(fromDate);
      start.setHours(0, 0, 0, 0);
      const end = new Date(toDate);
      end.setHours(23, 59, 59, 999);
      filter.closedAt = { $gte: start, $lte: end };
    }
  }
  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    filter.$or = [
      { fullName: regex },
      { name: regex },
      { surname: regex },
      { phoneNumber: regex }
    ];
  }
  return filter;
}

// GET /api/admin/archive/export - Export archive to Excel (Protected)
app.get('/api/admin/archive/export', authenticateAdmin, async (req, res) => {
  try {
    const filter = buildArchiveFilter(req);
    const leads = await Lead.find(filter)
      .sort({ closedAt: -1, updatedAt: -1 })
      .select('fullName name surname phoneNumber closedAt comment closedBy lastEditedBy label source')
      .lean();

    const LABEL_DISPLAY = {
      'Successful': 'Successful',
      'Call Back': 'Call Back',
      'Rejected': 'Rejected',
      'New Client': 'New Client'
    };
    const SOURCE_DISPLAY = {
      'instagram': 'Instagram',
      'telegram': 'Telegram',
      'word_of_mouth': 'Sarafan',
      'website': 'Website'
    };
    const ROLE_DISPLAY = {
      'manager': 'Boss Manager',
      'call_manager': 'Call Manager'
    };

    const HEADERS = ['Client full name (FIO)', 'Phone number', 'Date added to archive (closedAt)', 'Comment text', 'Who left the comment', 'Case result', 'Client source'];
    const toStr = (v) => (v == null || v === undefined ? '' : String(v));
    const rows = leads.map(lead => ({
      'Client full name (FIO)': toStr(lead.fullName || [lead.name, lead.surname].filter(Boolean).join(' ') || ''),
      'Phone number': toStr(lead.phoneNumber || ''),
      'Date added to archive (closedAt)': lead.closedAt ? new Date(lead.closedAt).toLocaleString() : '',
      'Comment text': toStr(lead.comment || ''),
      'Who left the comment': toStr(ROLE_DISPLAY[lead.lastEditedBy || lead.closedBy] || lead.closedBy || ''),
      'Case result': toStr(LABEL_DISPLAY[lead.label] || lead.label || ''),
      'Client source': toStr(SOURCE_DISPLAY[lead.source] || lead.source || '')
    }));

    // Analytics counts (Successful, Call Back, Rejected only)
    const countSuccessful = rows.filter(r => r['Case result'] === 'Successful').length;
    const countCallBack = rows.filter(r => r['Case result'] === 'Call Back').length;
    const countRejected = rows.filter(r => r['Case result'] === 'Rejected').length;

    const CASE_RESULT_COLORS = {
      'Successful': { fill: { patternType: 'solid', fgColor: { rgb: 'C6EFCE' } } },
      'Call Back': { fill: { patternType: 'solid', fgColor: { rgb: 'FFF2CC' } } },
      'Rejected': { fill: { patternType: 'solid', fgColor: { rgb: 'FFC7CE' } } }
    };
    const headerStyle = { font: { bold: true }, fill: { patternType: 'solid', fgColor: { rgb: 'E9E9E9' } } };

    const headerRow = HEADERS.map(h => ({ v: h, t: 's', s: headerStyle }));
    const sheetRows = [headerRow];

    rows.forEach(row => {
      const caseResult = row['Case result'];
      const cellStyle = CASE_RESULT_COLORS[caseResult] || {};
      const dataRow = [
        row['Client full name (FIO)'],
        row['Phone number'],
        row['Date added to archive (closedAt)'],
        row['Comment text'],
        row['Who left the comment'],
        { v: caseResult, t: 's', s: cellStyle },
        row['Client source']
      ];
      sheetRows.push(dataRow);
    });

    // Vertical spacing between table and Result section
    sheetRows.push([]);
    sheetRows.push([]);
    // Result analytics block at bottom
    sheetRows.push([{ v: 'Result', t: 's', s: { font: { bold: true, sz: 12 } } }]);
    sheetRows.push([{ v: `Successful: ${countSuccessful}`, t: 's' }]);
    sheetRows.push([{ v: `Call Back: ${countCallBack}`, t: 's' }]);
    sheetRows.push([{ v: `Rejected: ${countRejected}`, t: 's' }]);

    const ws = XLSX.utils.aoa_to_sheet(sheetRows);
    // Column widths for readability (character units)
    ws['!cols'] = [
      { wch: 28 },  // Client full name
      { wch: 16 },  // Phone number
      { wch: 24 },  // Date added to archive
      { wch: 40 },  // Comment text
      { wch: 18 },  // Who left the comment
      { wch: 14 },  // Case result
      { wch: 14 }   // Client source
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Archive');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    const filename = `archive_${new Date().toISOString().slice(0, 10)}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buf);
  } catch (error) {
    console.error('❌ [ERROR] Error exporting archive:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/admin/leads/:id/comment - Update archived lead comment (Protected)
app.post('/api/admin/leads/:id/comment', authenticateAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { comment } = req.body;

    const lead = await Lead.findById(id);
    if (!lead) {
      return res.status(404).json({ error: 'Lead not found' });
    }

    if (lead.status === 'new') {
      return res.status(400).json({ error: 'Only archived leads can be edited' });
    }

    if (req.user.role === 'call_manager' && lead.lastEditedBy === 'manager') {
      return res.status(403).json({ error: 'Forbidden: Manager has locked this comment' });
    }

    lead.comment = comment ? comment.trim() : '';
    lead.commentUpdatedAt = new Date();
    lead.lastEditedBy = req.user.role;
    lead.updatedAt = new Date();

    await lead.save();

    res.json({
      success: true,
      message: 'Comment updated',
      lead
    });
  } catch (error) {
    console.error('❌ [ERROR] Error updating archive comment:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/admin/analytics/priorities - Aggregated priority statistics (Manager only)
app.get('/api/admin/analytics/priorities', authenticateAdmin, requireManager, async (req, res) => {
  try {
    const pipeline = [
      { $unwind: '$priorities' },
      { $match: { priorities: { $in: PRIORITY_OPTIONS } } },
      {
        $group: {
          _id: '$priorities',
          count: { $sum: 1 }
        }
      }
    ];

    const raw = await Lead.aggregate(pipeline);

    const result = {};
    raw.forEach(item => {
      result[item._id] = item.count;
    });

    res.json({
      success: true,
      priorities: result
    });
  } catch (error) {
    console.error('❌ [ERROR] Error fetching priority analytics:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Lightweight polling endpoint: detect new "new" status clients since given timestamp
// Query params:
//   since: ISO timestamp string representing last seen createdAt
// Response:
//   { success, newClients, latestCreatedAt }
app.get('/api/admin/leads/poll', authenticateAdmin, async (req, res) => {
  try {
    const { since } = req.query;

    let sinceDate;
    if (since) {
      const parsed = new Date(since);
      if (isNaN(parsed.getTime())) {
        // Invalid timestamp -> treat as "now" to avoid counting historical data
        sinceDate = new Date();
      } else {
        sinceDate = parsed;
      }
    } else {
      // No timestamp provided -> treat as "now"
      sinceDate = new Date();
    }

    const match = {
      status: 'new',
      createdAt: { $gt: sinceDate }
    };

    const [newClients, latest] = await Promise.all([
      Lead.countDocuments(match),
      Lead.findOne(match).sort({ createdAt: -1 }).select('createdAt').lean()
    ]);

    res.json({
      success: true,
      newClients,
      latestCreatedAt: latest ? latest.createdAt.toISOString() : null
    });
  } catch (error) {
    console.error('❌ [ERROR] Error in leads poll endpoint:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = app;
