
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const { Pool } = require("pg");

const app = express();
const PORT = process.env.PORT || 3000;

// Allowed frontend website addresses
const allowedOrigins = (process.env.FRONTEND_URL || "")
  .split(",")
  .map(origin => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);

// Security middleware
app.use(helmet());

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin.replace(/\/$/, ""))) {
      return callback(null, true);
    }
    return callback(new Error("Origin not allowed by CORS"));
  }
}));

app.use(express.json({ limit: "10kb" }));

// Limit repeated submissions
const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many submissions. Please try again later."
  }
});

// Connect to Neon PostgreSQL
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false
  }
});

// Health check
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Kanti Student Club API is running!"
  });
});

// Receive contact form submissions
app.post("/api/contact", contactLimiter, async (req, res) => {
  try {
    const { full_name, email, subject, message } = req.body;

    // Validate required fields
    if (
      typeof full_name !== "string" ||
      typeof email !== "string" ||
      typeof subject !== "string" ||
      typeof message !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required fields."
      });
    }

    const name = full_name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();

    if (
      !name || !cleanEmail || !cleanSubject || !cleanMessage ||
      name.length > 100 ||
      cleanEmail.length > 255 ||
      cleanSubject.length > 200 ||
      cleanMessage.length > 5000
    ) {
      return res.status(400).json({
        success: false,
        message: "Please check your form fields and try again."
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address."
      });
    }

    // Save message in PostgreSQL
    const result = await pool.query(
      `INSERT INTO contact_messages
       (full_name, email, subject, message)
       VALUES ($1, $2, $3, $4)
       RETURNING id, created_at`,
      [name, cleanEmail, cleanSubject, cleanMessage]
    );

    return res.status(201).json({
      success: true,
      message: "Your message has been received by Kanti Student Club.",
      id: result.rows[0].id
    });

  } catch (error) {
    console.error("Contact form error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Something went wrong. Please try again later."
    });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`Kanti Student Club API running on port ${PORT}`);
});
