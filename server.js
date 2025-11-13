import express from "express";
import mongoose from "mongoose";
import axios from "axios";

const app = express();
app.use(express.json());

const uri = process.env.MONGODB_URI;
if (!uri) console.warn("MONGODB_URI not set (set it in Vercel env vars)");
mongoose.connect(uri, { useNewUrlParser: true, useUnifiedTopology: true })
  .then(() => console.log("✅ MongoDB connected"))
  .catch(err => console.log("Mongo connect error:", err.message));

const UserSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  balance: { type: Number, default: 0 } // stored in Naira (integer or float as you prefer)
});
const User = mongoose.model("User", UserSchema);

// Initialize Paystack transaction (returns authorization_url)
app.post("/api/pay", async (req, res) => {
  const { email, amount } = req.body; // amount in Naira
  try {
    const resp = await axios.post(
      "https://api.paystack.co/transaction/initialize",
      { email, amount: Math.round(amount * 100) }, // kobo
      { headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` } }
    );
    return res.json(resp.data);
  } catch (err) {
    return res.status(500).json({ error: err.response?.data || err.message });
  }
});

// Verify Paystack transaction by reference, credit user on success
app.get("/api/verify/:reference/:email/:amount", async (req, res) => {
  const { reference, email, amount } = req.params;
  try {
    const resp = await axios.get(
      `https://api.paystack.co/transaction/verify/${reference}`,
      { headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` } }
    );

    if (resp.data?.data?.status === "success") {
      const paidKobo = resp.data.data.amount;
      // Optionally compare paidKobo to expected amount
      const user = await User.findOneAndUpdate(
        { email },
        { $inc: { balance: paidKobo / 100 } },
        { new: true, upsert: true }
      );
      return res.json({ success: true, balance: user.balance });
    }
    return res.status(400).json({ success: false, detail: resp.data });
  } catch (err) {
    return res.status(500).json({ error: err.response?.data || err.message });
  }
});

// Simple balance endpoint
app.get("/api/balance/:email", async (req, res) => {
  const user = await User.findOne({ email: req.params.email });
  return res.json({ balance: user ? user.balance : 0 });
});

app.get("/", (req, res) => res.send("✅ QuickPay backend is live!"));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));