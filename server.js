const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 5000;
const SECRET_KEY = 'mediconnect-secret-key-2024';
const ADMIN_EMAIL = 'admin@mediconnect.com';
const ADMIN_PASSWORD = 'admin123';

// ── Middleware ──────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static('uploads'));

// ── Upload dirs ─────────────────────────────────────────────────────────────
['uploads', 'uploads/prescriptions', 'database'].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// ── Multer ───────────────────────────────────────────────────────────────────
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads/prescriptions/'),
  filename:    (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
});
const fileFilter = (req, file, cb) => {
  const ok = ['image/jpeg','image/png','image/webp','application/pdf'];
  ok.includes(file.mimetype) ? cb(null, true) : cb(new Error('Invalid file type'));
};
const upload = multer({ storage, fileFilter, limits: { fileSize: 5 * 1024 * 1024 } });

// ── Database ─────────────────────────────────────────────────────────────────
const db = new sqlite3.Database('./database/mediconnect.db', err => {
  if (err) { console.error('DB error:', err); return; }
  console.log('✅ Connected to SQLite database');
  db.run('PRAGMA foreign_keys = ON');
  initializeDatabase();
});

// ── Schema ───────────────────────────────────────────────────────────────────
function initializeDatabase() {
  db.serialize(() => {
    // Patients
    db.run(`CREATE TABLE IF NOT EXISTS patients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
      phone TEXT, address TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // Pharmacy owners
    db.run(`CREATE TABLE IF NOT EXISTS pharmacy_owners (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
      pharmacy_name TEXT NOT NULL, phone TEXT, address TEXT,
      latitude REAL, longitude REAL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // Doctor clients (assistant accounts)
    db.run(`CREATE TABLE IF NOT EXISTS doctor_clients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
      doctor_name TEXT NOT NULL, specialization TEXT, phone TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // Doctors directory (managed by admin)
    db.run(`CREATE TABLE IF NOT EXISTS doctors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, specialization TEXT NOT NULL,
      hospital_clinic TEXT, diseases TEXT,
      available_days TEXT, time_slots TEXT,
      consultation_fee REAL DEFAULT 0,
      phone TEXT, email TEXT, address TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`, () => insertSampleDoctors());

    // Prescriptions
    db.run(`CREATE TABLE IF NOT EXISTS prescriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL, file_path TEXT NOT NULL,
      medicines TEXT, doctor_name TEXT, raw_ocr_text TEXT,
      upload_date DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (patient_id) REFERENCES patients(id)
    )`);

    // Reminders
    db.run(`CREATE TABLE IF NOT EXISTS reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL, medicine_name TEXT NOT NULL,
      dosage TEXT NOT NULL, frequency TEXT NOT NULL,
      start_date DATE NOT NULL, end_date DATE, time TEXT NOT NULL,
      active INTEGER DEFAULT 1, created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (patient_id) REFERENCES patients(id)
    )`);

    // Pharmacy inventory
    db.run(`CREATE TABLE IF NOT EXISTS pharmacy_inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pharmacy_id INTEGER NOT NULL, medicine_name TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 0, price REAL DEFAULT 0, expiry_date DATE,
      FOREIGN KEY (pharmacy_id) REFERENCES pharmacy_owners(id)
    )`);

    // Appointments (updated with doctor_id FK to doctors table)
    db.run(`CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      doctor_id INTEGER,
      doctor_client_id INTEGER,
      appointment_date DATETIME NOT NULL,
      time_slot TEXT,
      reason TEXT,
      status TEXT DEFAULT 'pending',
      notes TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (patient_id) REFERENCES patients(id),
      FOREIGN KEY (doctor_id) REFERENCES doctors(id)
    )`);

    // Pharmacies (admin-managed, separate from pharmacy_owners accounts)
    db.run(`CREATE TABLE IF NOT EXISTS pharmacies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, address TEXT,
      latitude REAL, longitude REAL,
      phone TEXT, email TEXT,
      available_medicines TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`, () => insertSamplePharmacies());

    // Prescription requests
    db.run(`CREATE TABLE IF NOT EXISTS prescription_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL, prescription_id INTEGER NOT NULL,
      pharmacy_id INTEGER NOT NULL, status TEXT DEFAULT 'pending',
      estimated_time TEXT, pharmacy_notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (patient_id) REFERENCES patients(id),
      FOREIGN KEY (prescription_id) REFERENCES prescriptions(id)
    )`);
  });
}

// ── Seed data ─────────────────────────────────────────────────────────────────
function insertSampleDoctors() {
  db.get('SELECT COUNT(*) as c FROM doctors', (err, row) => {
    if (row && row.c === 0) {
      const docs = [
        ['Dr. Rajesh Kumar',  'Cardiologist',  'Apollo Hospitals',   'Heart Disease, Hypertension, Arrhythmia', 'Mon,Wed,Fri', '09:00-12:00,14:00-17:00', 800,  '9876543210', 'rajesh@example.com',  '123 Health St, Chennai'],
        ['Dr. Priya Sharma',  'Dermatologist', 'Skin Care Clinic',   'Skin Allergies, Acne, Eczema, Psoriasis', 'Tue,Thu,Sat', '10:00-13:00,15:00-18:00', 600,  '9876543211', 'priya@example.com',   '456 Skin Rd, Chennai'],
        ['Dr. Amit Patel',    'Orthopedic',    'Bone & Joint Centre','Bone Fractures, Arthritis, Joint Pain',    'Mon-Fri',     '08:00-12:00,13:00-17:00', 900,  '9876543212', 'amit@example.com',    '789 Bone Ave, Chennai'],
        ['Dr. Sneha Reddy',   'Pediatrician',  'Kids Health Hub',    'Child Fever, Vaccination, Growth Issues',  'Mon,Wed,Fri,Sat','09:00-12:00,16:00-19:00',500, '9876543213','sneha@example.com',  '321 Kids Ln, Chennai'],
        ['Dr. Vikram Singh',  'Neurologist',   'Neuro Care Centre',  'Migraine, Epilepsy, Stroke, Alzheimers',   'Tue,Thu',     '10:00-14:00',             1000, '9876543214', 'vikram@example.com',  '654 Neuro Center, Chennai'],
        ['Dr. Ananya Iyer',   'Gynecologist',  'Women Wellness Clinic','PCOS, Pregnancy Care, Infertility',     'Mon,Tue,Thu,Fri','09:00-13:00,15:00-18:00',750,'9876543215','ananya@example.com', '101 Women Care St, Chennai'],
        ['Dr. Karthik Nair',  'ENT Specialist','ENT & Allergy Clinic','Ear Infection, Sinusitis, Hearing Loss',  'Wed,Thu,Sat', '10:00-13:00,16:00-19:00', 550,  '9876543216', 'karthik@example.com', '202 ENT Road, Chennai'],
      ];
      const stmt = db.prepare('INSERT INTO doctors (name,specialization,hospital_clinic,diseases,available_days,time_slots,consultation_fee,phone,email,address) VALUES (?,?,?,?,?,?,?,?,?,?)');
      docs.forEach(d => stmt.run(d));
      stmt.finalize();
      console.log('✅ Sample doctors inserted');
    }
  });
}

function insertSamplePharmacies() {
  db.get('SELECT COUNT(*) as c FROM pharmacies', (err, row) => {
    if (row && row.c === 0) {
      const pharmas = [
        ['Apollo Pharmacy',    '10 Anna Salai, Chennai',    13.0827, 80.2707, '9998887771', 'apollo@pharm.com',   'Paracetamol,Amoxicillin,Ibuprofen,Cetirizine,Metformin'],
        ['MedPlus Health',     '25 T Nagar, Chennai',       13.0418, 80.2341, '9998887772', 'medplus@pharm.com',  'Paracetamol,Aspirin,Metformin,Omeprazole,Atorvastatin'],
        ['Wellness Forever',   '50 Adyar, Chennai',         13.0067, 80.2574, '9998887773', 'wellness@pharm.com', 'Amoxicillin,Ibuprofen,Cetirizine,Pantoprazole,Azithromycin'],
        ['Netmeds Pharmacy',   '12 Nungambakkam, Chennai',  13.0569, 80.2425, '9998887774', 'netmeds@pharm.com',  'Paracetamol,Cetirizine,Doxycycline,Metformin,Lisinopril'],
        ['LifeCare Pharmacy',  '8 Velachery, Chennai',      12.9815, 80.2180, '9998887775', 'lifecare@pharm.com', 'Ibuprofen,Aspirin,Amoxicillin,Omeprazole,Atorvastatin'],
      ];
      const stmt = db.prepare('INSERT INTO pharmacies (name,address,latitude,longitude,phone,email,available_medicines) VALUES (?,?,?,?,?,?,?)');
      pharmas.forEach(p => stmt.run(p));
      stmt.finalize();
      console.log('✅ Sample pharmacies inserted');
    }
  });
}

// ── Auth middleware ───────────────────────────────────────────────────────────
function auth(req, res, next) {
  const token = (req.headers['authorization'] || '').split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token provided' });
  jwt.verify(token, SECRET_KEY, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid token' });
    req.user = user;
    next();
  });
}

// ════════════════════════════════════════════════════════════════
//  AUTH ROUTES
// ════════════════════════════════════════════════════════════════

// Admin login
app.post('/api/auth/admin/login', (req, res) => {
  const { email, password } = req.body;
  if (email === ADMIN_EMAIL && password === ADMIN_PASSWORD) {
    const token = jwt.sign({ id: 0, type: 'admin' }, SECRET_KEY, { expiresIn: '24h' });
    return res.json({ token, user: { id: 0, name: 'Administrator', email: ADMIN_EMAIL } });
  }
  res.status(401).json({ error: 'Invalid admin credentials' });
});

// Patient register/login
app.post('/api/auth/patient/register', async (req, res) => {
  const { name, email, password, phone, address } = req.body;
  if (!name || !email || !password) return res.status(400).json({ error: 'Missing required fields' });
  const hashed = await bcrypt.hash(password, 10);
  db.run('INSERT INTO patients (name,email,password,phone,address) VALUES (?,?,?,?,?)',
    [name, email, hashed, phone, address],
    function(err) {
      if (err) return res.status(400).json({ error: 'Email already exists' });
      res.json({ message: 'Patient registered successfully', userId: this.lastID });
    });
});

app.post('/api/auth/patient/login', (req, res) => {
  const { email, password } = req.body;
  db.get('SELECT * FROM patients WHERE email=?', [email], async (err, user) => {
    if (err || !user) return res.status(401).json({ error: 'Invalid credentials' });
    if (!await bcrypt.compare(password, user.password)) return res.status(401).json({ error: 'Invalid credentials' });
    const token = jwt.sign({ id: user.id, type: 'patient' }, SECRET_KEY, { expiresIn: '24h' });
    res.json({ token, user: { id: user.id, name: user.name, email: user.email, phone: user.phone, address: user.address } });
  });
});

// Pharmacy register/login
app.post('/api/auth/pharmacy/register', async (req, res) => {
  const { name, email, password, pharmacy_name, phone, address, latitude, longitude } = req.body;
  const hashed = await bcrypt.hash(password, 10);
  db.run('INSERT INTO pharmacy_owners (name,email,password,pharmacy_name,phone,address,latitude,longitude) VALUES (?,?,?,?,?,?,?,?)',
    [name, email, hashed, pharmacy_name, phone, address, latitude, longitude],
    function(err) {
      if (err) return res.status(400).json({ error: 'Email already exists' });
      res.json({ message: 'Pharmacy registered', userId: this.lastID });
    });
});

app.post('/api/auth/pharmacy/login', (req, res) => {
  const { email, password } = req.body;
  db.get('SELECT * FROM pharmacy_owners WHERE email=?', [email], async (err, user) => {
    if (err || !user) return res.status(401).json({ error: 'Invalid credentials' });
    if (!await bcrypt.compare(password, user.password)) return res.status(401).json({ error: 'Invalid credentials' });
    const token = jwt.sign({ id: user.id, type: 'pharmacy' }, SECRET_KEY, { expiresIn: '24h' });
    res.json({ token, user: { id: user.id, name: user.name, email: user.email, pharmacy_name: user.pharmacy_name } });
  });
});

// Doctor register/login
app.post('/api/auth/doctor/register', async (req, res) => {
  const { name, email, password, doctor_name, specialization, phone } = req.body;
  const hashed = await bcrypt.hash(password, 10);
  db.run('INSERT INTO doctor_clients (name,email,password,doctor_name,specialization,phone) VALUES (?,?,?,?,?,?)',
    [name, email, hashed, doctor_name, specialization, phone],
    function(err) {
      if (err) return res.status(400).json({ error: 'Email already exists' });
      res.json({ message: 'Doctor registered', userId: this.lastID });
    });
});

app.post('/api/auth/doctor/login', (req, res) => {
  const { email, password } = req.body;
  db.get('SELECT * FROM doctor_clients WHERE email=?', [email], async (err, user) => {
    if (err || !user) return res.status(401).json({ error: 'Invalid credentials' });
    if (!await bcrypt.compare(password, user.password)) return res.status(401).json({ error: 'Invalid credentials' });
    const token = jwt.sign({ id: user.id, type: 'doctor' }, SECRET_KEY, { expiresIn: '24h' });
    res.json({ token, user: { id: user.id, name: user.name, email: user.email, doctor_name: user.doctor_name, specialization: user.specialization } });
  });
});

// ════════════════════════════════════════════════════════════════
//  DOCTORS (Admin CRUD)
// ════════════════════════════════════════════════════════════════

app.get('/api/doctors', (req, res) => {
  db.all('SELECT * FROM doctors ORDER BY name', (err, rows) => {
    if (err) return res.status(500).json({ error: 'Failed to fetch doctors' });
    res.json(rows);
  });
});

app.get('/api/doctors/search', (req, res) => {
  const { disease, specialization } = req.query;
  let query = 'SELECT * FROM doctors WHERE 1=1';
  const params = [];
  if (disease)        { query += ' AND diseases LIKE ?';       params.push(`%${disease}%`); }
  if (specialization) { query += ' AND specialization LIKE ?'; params.push(`%${specialization}%`); }
  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: 'Search failed' });
    res.json(rows);
  });
});

app.get('/api/doctors/:id', (req, res) => {
  db.get('SELECT * FROM doctors WHERE id=?', [req.params.id], (err, row) => {
    if (err || !row) return res.status(404).json({ error: 'Doctor not found' });
    res.json(row);
  });
});

app.post('/api/doctors', auth, (req, res) => {
  if (req.user.type !== 'admin') return res.status(403).json({ error: 'Admin only' });
  const { name, specialization, hospital_clinic, diseases, available_days, time_slots, consultation_fee, phone, email, address } = req.body;
  if (!name || !specialization) return res.status(400).json({ error: 'Name and specialization required' });
  db.run('INSERT INTO doctors (name,specialization,hospital_clinic,diseases,available_days,time_slots,consultation_fee,phone,email,address) VALUES (?,?,?,?,?,?,?,?,?,?)',
    [name, specialization, hospital_clinic, diseases, available_days, time_slots, consultation_fee||0, phone, email, address],
    function(err) {
      if (err) return res.status(500).json({ error: 'Failed to add doctor' });
      res.json({ message: 'Doctor added', doctorId: this.lastID });
    });
});

app.put('/api/doctors/:id', auth, (req, res) => {
  if (req.user.type !== 'admin') return res.status(403).json({ error: 'Admin only' });
  const { name, specialization, hospital_clinic, diseases, available_days, time_slots, consultation_fee, phone, email, address } = req.body;
  db.run('UPDATE doctors SET name=?,specialization=?,hospital_clinic=?,diseases=?,available_days=?,time_slots=?,consultation_fee=?,phone=?,email=?,address=? WHERE id=?',
    [name, specialization, hospital_clinic, diseases, available_days, time_slots, consultation_fee||0, phone, email, address, req.params.id],
    function(err) {
      if (err) return res.status(500).json({ error: 'Failed to update doctor' });
      res.json({ message: 'Doctor updated' });
    });
});

app.delete('/api/doctors/:id', auth, (req, res) => {
  if (req.user.type !== 'admin') return res.status(403).json({ error: 'Admin only' });
  db.run('DELETE FROM doctors WHERE id=?', [req.params.id], err => {
    if (err) return res.status(500).json({ error: 'Failed to delete doctor' });
    res.json({ message: 'Doctor deleted' });
  });
});

// ════════════════════════════════════════════════════════════════
//  APPOINTMENTS
// ════════════════════════════════════════════════════════════════

app.post('/api/appointments', auth, (req, res) => {
  if (req.user.type !== 'patient') return res.status(403).json({ error: 'Patients only' });
  const { doctor_id, appointment_date, time_slot, reason } = req.body;
  if (!doctor_id || !appointment_date || !time_slot) return res.status(400).json({ error: 'Missing required fields' });

  // Check slot not already taken
  db.get('SELECT id FROM appointments WHERE doctor_id=? AND appointment_date=? AND time_slot=? AND status != ?',
    [doctor_id, appointment_date, time_slot, 'cancelled'],
    (err, existing) => {
      if (existing) return res.status(400).json({ error: 'This time slot is already booked' });
      db.run('INSERT INTO appointments (patient_id,doctor_id,appointment_date,time_slot,reason,status) VALUES (?,?,?,?,?,?)',
        [req.user.id, doctor_id, appointment_date, time_slot, reason, 'booked'],
        function(err) {
          if (err) return res.status(500).json({ error: 'Failed to book appointment' });
          res.json({ message: 'Appointment booked successfully', appointmentId: this.lastID });
        });
    });
});

app.get('/api/appointments/patient', auth, (req, res) => {
  if (req.user.type !== 'patient') return res.status(403).json({ error: 'Patients only' });
  db.all(`SELECT a.*, d.name as doctor_name, d.specialization, d.hospital_clinic, d.consultation_fee
    FROM appointments a LEFT JOIN doctors d ON a.doctor_id=d.id
    WHERE a.patient_id=? ORDER BY a.appointment_date DESC`,
    [req.user.id], (err, rows) => {
      if (err) return res.status(500).json({ error: 'Failed to fetch appointments' });
      res.json(rows);
    });
});

app.get('/api/appointments/doctor', auth, (req, res) => {
  if (req.user.type !== 'doctor') return res.status(403).json({ error: 'Doctors only' });
  db.all(`SELECT a.*, p.name as patient_name, p.phone, p.email
    FROM appointments a JOIN patients p ON a.patient_id=p.id
    WHERE a.doctor_client_id=? ORDER BY a.appointment_date DESC`,
    [req.user.id], (err, rows) => {
      if (err) return res.status(500).json({ error: 'Failed to fetch appointments' });
      res.json(rows);
    });
});

app.get('/api/appointments/available-slots', (req, res) => {
  const { doctor_id, date } = req.query;
  if (!doctor_id || !date) return res.status(400).json({ error: 'doctor_id and date required' });
  db.get('SELECT time_slots FROM doctors WHERE id=?', [doctor_id], (err, doctor) => {
    if (!doctor) return res.status(404).json({ error: 'Doctor not found' });
    const allSlots = doctor.time_slots ? doctor.time_slots.split(',').map(s => s.trim()) : [];
    db.all('SELECT time_slot FROM appointments WHERE doctor_id=? AND appointment_date=? AND status != ?',
      [doctor_id, date, 'cancelled'],
      (err, booked) => {
        const bookedSlots = booked.map(b => b.time_slot);
        const available = allSlots.filter(s => !bookedSlots.includes(s));
        res.json({ all: allSlots, booked: bookedSlots, available });
      });
  });
});

app.put('/api/appointments/:id', auth, (req, res) => {
  const { status, notes } = req.body;
  db.run('UPDATE appointments SET status=?,notes=? WHERE id=?',
    [status, notes, req.params.id], err => {
      if (err) return res.status(500).json({ error: 'Update failed' });
      res.json({ message: 'Appointment updated' });
    });
});

// ════════════════════════════════════════════════════════════════
//  PRESCRIPTIONS (OCR simulation)
// ════════════════════════════════════════════════════════════════

// Common medicine names for OCR keyword extraction
const MEDICINE_KEYWORDS = [
  'paracetamol','acetaminophen','ibuprofen','aspirin','amoxicillin','azithromycin',
  'doxycycline','ciprofloxacin','metformin','atorvastatin','omeprazole','pantoprazole',
  'cetirizine','loratadine','fexofenadine','prednisolone','dexamethasone','hydroxychloroquine',
  'amlodipine','lisinopril','metoprolol','ramipril','losartan','telmisartan',
  'sertraline','fluoxetine','escitalopram','alprazolam','clonazepam','diazepam',
  'montelukast','salbutamol','levothyroxine','insulin','glipizide','glibenclamide',
  'clopidogrel','warfarin','enoxaparin','ranitidine','domperidone','ondansetron',
  'multivitamin','vitamin c','vitamin d','calcium','iron','folic acid','zinc',
  'diclofenac','naproxen','tramadol','codeine','morphine','gabapentin',
  'acyclovir','valacyclovir','fluconazole','clotrimazole','metronidazole','tinidazole'
];

function simulateOCR(filename) {
  // Deterministically pick medicines based on filename hash
  const hash = filename.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  const count = 3 + (hash % 3); // 3–5 medicines
  const picked = [];
  for (let i = 0; i < count; i++) {
    const med = MEDICINE_KEYWORDS[(hash + i * 7) % MEDICINE_KEYWORDS.length];
    const name = med.charAt(0).toUpperCase() + med.slice(1);
    const doses = ['250mg','500mg','10mg','20mg','40mg','5mg','100mg','1000mg'];
    const freqs = ['Once daily','Twice daily','Three times daily','As needed'];
    const durs  = ['3 days','5 days','7 days','10 days','14 days','1 month'];
    picked.push({
      name: `${name} ${doses[(hash + i * 3) % doses.length]}`,
      dosage: '1 tablet',
      frequency: freqs[(hash + i) % freqs.length],
      duration: durs[(hash + i * 2) % durs.length]
    });
  }
  const rawText = `PRESCRIPTION\nDoctor: Dr. Sample\nDate: ${new Date().toLocaleDateString()}\n` +
    picked.map(m => `${m.name} - ${m.dosage} ${m.frequency} for ${m.duration}`).join('\n');
  return { medicines: picked, rawText };
}

app.post('/api/prescriptions/upload', auth, upload.single('prescription'), (req, res) => {
  if (req.user.type !== 'patient') return res.status(403).json({ error: 'Patients only' });
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

  const { medicines, rawText } = simulateOCR(req.file.filename);
  const doctorName = req.body.doctor_name || 'Dr. Sample Doctor';

  db.run('INSERT INTO prescriptions (patient_id,file_path,medicines,doctor_name,raw_ocr_text) VALUES (?,?,?,?,?)',
    [req.user.id, req.file.path, JSON.stringify(medicines), doctorName, rawText],
    function(err) {
      if (err) return res.status(500).json({ error: 'Failed to save prescription' });
      res.json({ message: 'Prescription uploaded and analyzed', prescriptionId: this.lastID, medicines, rawText, doctorName });
    });
});

app.get('/api/prescriptions', auth, (req, res) => {
  db.all('SELECT * FROM prescriptions WHERE patient_id=? ORDER BY upload_date DESC', [req.user.id], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Failed to fetch' });
    res.json(rows.map(p => ({ ...p, medicines: JSON.parse(p.medicines || '[]') })));
  });
});

// ════════════════════════════════════════════════════════════════
//  REMINDERS
// ════════════════════════════════════════════════════════════════

app.post('/api/reminders', auth, (req, res) => {
  if (req.user.type !== 'patient') return res.status(403).json({ error: 'Patients only' });
  const { medicine_name, dosage, frequency, start_date, end_date, time } = req.body;
  if (!medicine_name || !dosage || !frequency || !start_date || !time)
    return res.status(400).json({ error: 'Missing required fields' });
  db.run('INSERT INTO reminders (patient_id,medicine_name,dosage,frequency,start_date,end_date,time) VALUES (?,?,?,?,?,?,?)',
    [req.user.id, medicine_name, dosage, frequency, start_date, end_date, time],
    function(err) {
      if (err) return res.status(500).json({ error: 'Failed to create reminder' });
      res.json({ message: 'Reminder created', reminderId: this.lastID });
    });
});

app.get('/api/reminders', auth, (req, res) => {
  if (req.user.type !== 'patient') return res.status(403).json({ error: 'Patients only' });
  db.all('SELECT * FROM reminders WHERE patient_id=? AND active=1 ORDER BY time', [req.user.id], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Fetch failed' });
    res.json(rows);
  });
});

app.delete('/api/reminders/:id', auth, (req, res) => {
  db.run('UPDATE reminders SET active=0 WHERE id=? AND patient_id=?', [req.params.id, req.user.id], err => {
    if (err) return res.status(500).json({ error: 'Delete failed' });
    res.json({ message: 'Reminder deleted' });
  });
});

// ════════════════════════════════════════════════════════════════
//  PHARMACIES (admin-managed directory)
// ════════════════════════════════════════════════════════════════

app.get('/api/pharmacies', (req, res) => {
  db.all('SELECT * FROM pharmacies ORDER BY name', (err, rows) => {
    if (err) return res.status(500).json({ error: 'Fetch failed' });
    res.json(rows);
  });
});

app.post('/api/pharmacies/search', (req, res) => {
  const { medicines } = req.body;
  db.all('SELECT * FROM pharmacies', (err, pharmacies) => {
    if (err) return res.status(500).json({ error: 'Fetch failed' });
    const results = pharmacies.map(ph => {
      const avail = (ph.available_medicines || '').split(',').map(m => m.trim().toLowerCase());
      const matched = medicines ? medicines.filter(m => avail.some(a => a.includes(m.toLowerCase()))) : [];
      return { ...ph, matched_medicines: matched, match_count: matched.length };
    });
    results.sort((a, b) => b.match_count - a.match_count);
    res.json(results);
  });
});

app.post('/api/pharmacies', auth, (req, res) => {
  if (req.user.type !== 'admin') return res.status(403).json({ error: 'Admin only' });
  const { name, address, latitude, longitude, phone, email, available_medicines } = req.body;
  if (!name) return res.status(400).json({ error: 'Name required' });
  db.run('INSERT INTO pharmacies (name,address,latitude,longitude,phone,email,available_medicines) VALUES (?,?,?,?,?,?,?)',
    [name, address, latitude, longitude, phone, email, available_medicines],
    function(err) {
      if (err) return res.status(500).json({ error: 'Failed to add pharmacy' });
      res.json({ message: 'Pharmacy added', pharmacyId: this.lastID });
    });
});

app.put('/api/pharmacies/:id', auth, (req, res) => {
  if (req.user.type !== 'admin') return res.status(403).json({ error: 'Admin only' });
  const { name, address, latitude, longitude, phone, email, available_medicines } = req.body;
  db.run('UPDATE pharmacies SET name=?,address=?,latitude=?,longitude=?,phone=?,email=?,available_medicines=? WHERE id=?',
    [name, address, latitude, longitude, phone, email, available_medicines, req.params.id],
    err => {
      if (err) return res.status(500).json({ error: 'Update failed' });
      res.json({ message: 'Pharmacy updated' });
    });
});

app.delete('/api/pharmacies/:id', auth, (req, res) => {
  if (req.user.type !== 'admin') return res.status(403).json({ error: 'Admin only' });
  db.run('DELETE FROM pharmacies WHERE id=?', [req.params.id], err => {
    if (err) return res.status(500).json({ error: 'Delete failed' });
    res.json({ message: 'Pharmacy deleted' });
  });
});

// Pharmacy inventory (pharmacy owner portal)
app.get('/api/pharmacy/inventory', auth, (req, res) => {
  if (req.user.type !== 'pharmacy') return res.status(403).json({ error: 'Pharmacy owners only' });
  db.all('SELECT * FROM pharmacy_inventory WHERE pharmacy_id=?', [req.user.id], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Fetch failed' });
    res.json(rows);
  });
});

app.post('/api/pharmacy/inventory', auth, (req, res) => {
  if (req.user.type !== 'pharmacy') return res.status(403).json({ error: 'Pharmacy owners only' });
  const { medicine_name, quantity, price, expiry_date } = req.body;
  if (!medicine_name || quantity === undefined) return res.status(400).json({ error: 'Missing fields' });
  db.run('INSERT INTO pharmacy_inventory (pharmacy_id,medicine_name,quantity,price,expiry_date) VALUES (?,?,?,?,?)',
    [req.user.id, medicine_name, quantity, price, expiry_date],
    function(err) {
      if (err) return res.status(500).json({ error: 'Failed to add' });
      res.json({ message: 'Medicine added', itemId: this.lastID });
    });
});

app.put('/api/pharmacy/inventory/:id', auth, (req, res) => {
  if (req.user.type !== 'pharmacy') return res.status(403).json({ error: 'Pharmacy owners only' });
  const { quantity, price } = req.body;
  db.run('UPDATE pharmacy_inventory SET quantity=?,price=? WHERE id=? AND pharmacy_id=?',
    [quantity, price, req.params.id, req.user.id],
    err => {
      if (err) return res.status(500).json({ error: 'Update failed' });
      res.json({ message: 'Updated' });
    });
});

app.delete('/api/pharmacy/inventory/:id', auth, (req, res) => {
  if (req.user.type !== 'pharmacy') return res.status(403).json({ error: 'Pharmacy owners only' });
  db.run('DELETE FROM pharmacy_inventory WHERE id=? AND pharmacy_id=?', [req.params.id, req.user.id], err => {
    if (err) return res.status(500).json({ error: 'Delete failed' });
    res.json({ message: 'Deleted' });
  });
});

// ════════════════════════════════════════════════════════════════
//  PRESCRIPTION REQUESTS
// ════════════════════════════════════════════════════════════════

app.post('/api/prescription-requests', auth, (req, res) => {
  if (req.user.type !== 'patient') return res.status(403).json({ error: 'Patients only' });
  const { prescription_id, pharmacy_id } = req.body;
  db.run('INSERT INTO prescription_requests (patient_id,prescription_id,pharmacy_id) VALUES (?,?,?)',
    [req.user.id, prescription_id, pharmacy_id],
    function(err) {
      if (err) return res.status(500).json({ error: 'Failed' });
      res.json({ message: 'Request sent', requestId: this.lastID });
    });
});

app.get('/api/prescription-requests/pharmacy', auth, (req, res) => {
  if (req.user.type !== 'pharmacy') return res.status(403).json({ error: 'Pharmacy only' });
  db.all(`SELECT pr.*, p.name as patient_name, p.phone, pres.medicines, pres.doctor_name
    FROM prescription_requests pr
    JOIN patients p ON pr.patient_id=p.id
    JOIN prescriptions pres ON pr.prescription_id=pres.id
    WHERE pr.pharmacy_id=? ORDER BY pr.created_at DESC`, [req.user.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Fetch failed' });
      res.json(rows.map(r => ({ ...r, medicines: JSON.parse(r.medicines || '[]') })));
    });
});

app.put('/api/prescription-requests/:id', auth, (req, res) => {
  const { status, estimated_time, pharmacy_notes } = req.body;
  db.run('UPDATE prescription_requests SET status=?,estimated_time=?,pharmacy_notes=?,updated_at=CURRENT_TIMESTAMP WHERE id=?',
    [status, estimated_time, pharmacy_notes, req.params.id],
    err => {
      if (err) return res.status(500).json({ error: 'Update failed' });
      res.json({ message: 'Updated' });
    });
});

app.get('/api/prescription-requests/patient', auth, (req, res) => {
  db.all(`SELECT pr.*, ph.name as pharmacy_name, ph.phone as pharmacy_phone, ph.address as pharmacy_address
    FROM prescription_requests pr JOIN pharmacies ph ON pr.pharmacy_id=ph.id
    WHERE pr.patient_id=? ORDER BY pr.created_at DESC`, [req.user.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Fetch failed' });
      res.json(rows);
    });
});

// ════════════════════════════════════════════════════════════════
//  PATIENT RECORDS (for doctor portal)
// ════════════════════════════════════════════════════════════════

app.get('/api/patients/:id/records', auth, (req, res) => {
  if (req.user.type !== 'doctor' && req.user.type !== 'admin') return res.status(403).json({ error: 'Unauthorized' });
  Promise.all([
    new Promise(resolve => db.get('SELECT id,name,email,phone,address FROM patients WHERE id=?', [req.params.id], (e, r) => resolve(r || {}))),
    new Promise(resolve => db.all('SELECT * FROM prescriptions WHERE patient_id=? ORDER BY upload_date DESC', [req.params.id], (e, r) => resolve(r || []))),
    new Promise(resolve => db.all('SELECT a.*, d.name as doctor_name FROM appointments a LEFT JOIN doctors d ON a.doctor_id=d.id WHERE a.patient_id=? ORDER BY a.appointment_date DESC LIMIT 10', [req.params.id], (e, r) => resolve(r || [])))
  ]).then(([patient, prescriptions, appointments]) => {
    res.json({ patient, prescriptions: prescriptions.map(p => ({ ...p, medicines: JSON.parse(p.medicines || '[]') })), appointments });
  });
});

// ════════════════════════════════════════════════════════════════
//  ADMIN ANALYTICS
// ════════════════════════════════════════════════════════════════

app.get('/api/admin/statistics', auth, (req, res) => {
  if (req.user.type !== 'admin') return res.status(403).json({ error: 'Admin only' });

  const queries = {
    patients:     () => new Promise(r => db.get('SELECT COUNT(*) c FROM patients', (e, row) => r(row?.c || 0))),
    pharmacies:   () => new Promise(r => db.get('SELECT COUNT(*) c FROM pharmacy_owners', (e, row) => r(row?.c || 0))),
    doctors:      () => new Promise(r => db.get('SELECT COUNT(*) c FROM doctors', (e, row) => r(row?.c || 0))),
    prescriptions:() => new Promise(r => db.get('SELECT COUNT(*) c FROM prescriptions', (e, row) => r(row?.c || 0))),
    apptTotal:    () => new Promise(r => db.get('SELECT COUNT(*) c FROM appointments', (e, row) => r(row?.c || 0))),
    apptBooked:   () => new Promise(r => db.get("SELECT COUNT(*) c FROM appointments WHERE status='booked'", (e, row) => r(row?.c || 0))),
    apptCompleted:() => new Promise(r => db.get("SELECT COUNT(*) c FROM appointments WHERE status='completed'", (e, row) => r(row?.c || 0))),
    apptCancelled:() => new Promise(r => db.get("SELECT COUNT(*) c FROM appointments WHERE status='cancelled'", (e, row) => r(row?.c || 0))),
    topDoctors:   () => new Promise(r => db.all("SELECT d.name, COUNT(a.id) cnt FROM appointments a JOIN doctors d ON a.doctor_id=d.id GROUP BY d.id ORDER BY cnt DESC LIMIT 5", (e, rows) => r(rows || []))),
    monthlyAppts: () => new Promise(r => db.all("SELECT strftime('%Y-%m',appointment_date) mo, COUNT(*) cnt FROM appointments GROUP BY mo ORDER BY mo DESC LIMIT 6", (e, rows) => r(rows || []))),
    apptByStatus: () => new Promise(r => db.all("SELECT status, COUNT(*) cnt FROM appointments GROUP BY status", (e, rows) => r(rows || []))),
  };

  Promise.all(Object.values(queries).map(fn => fn())).then(([patients, pharmacies, doctors, prescriptions, apptTotal, apptBooked, apptCompleted, apptCancelled, topDoctors, monthlyAppts, apptByStatus]) => {
    res.json({ patients, pharmacies, doctors, prescriptions, appointments: { total: apptTotal, booked: apptBooked, completed: apptCompleted, cancelled: apptCancelled }, topDoctors, monthlyAppts, apptByStatus });
  });
});

app.get('/api/admin/patients', auth, (req, res) => {
  if (req.user.type !== 'admin') return res.status(403).json({ error: 'Admin only' });
  db.all('SELECT id,name,email,phone,address,created_at FROM patients ORDER BY created_at DESC', (e, rows) => res.json(rows || []));
});

app.get('/api/admin/all-appointments', auth, (req, res) => {
  if (req.user.type !== 'admin') return res.status(403).json({ error: 'Admin only' });
  db.all(`SELECT a.*, p.name as patient_name, d.name as doctor_name, d.specialization
    FROM appointments a JOIN patients p ON a.patient_id=p.id LEFT JOIN doctors d ON a.doctor_id=d.id
    ORDER BY a.appointment_date DESC`, (e, rows) => res.json(rows || []));
});

// ════════════════════════════════════════════════════════════════
//  START
// ════════════════════════════════════════════════════════════════
app.listen(PORT, () => console.log(`🚀 MediConnect Backend running on http://localhost:${PORT}`));
