# SHANU DIGITAL SERVICES

## Setup in Termux
1. Install Node.js: `pkg install nodejs-lts`
2. Install dependencies: `npm install`
3. Copy environment file: `cp .env.example .env`
4. Edit `.env` and set:
   - MongoDB Atlas connection string in `MONGODB_URI`
   - A long random `JWT_SECRET`
   - A strong `ADMIN_PASSWORD` and `ADMIN_EMAIL`
5. Start: `npm start`
6. Open `http://127.0.0.1:3000`

## Render
- Build command: `npm install`
- Start command: `npm start`
- Add all required `.env` values under Render Environment.
- Use MongoDB Atlas for persistent storage.

## Important
- This is an independent service-management portal, not a government or UTIITSL website.
- UTI functions are not connected. Set `UTI_INTEGRATION_ENABLED=true` only after receiving written authorization and implementing the approved integration.
- Payment order creation is disabled until verified Razorpay keys are configured. Add a proper Razorpay Checkout flow and webhook verification before accepting real payments.
- Never collect or store UTI passwords, OTPs, Aadhaar OTPs or other portal credentials.
- Do not charge customers for government/UTI services unless you are authorized and the fee is transparently disclosed.
- Admin is created automatically on first start using ADMIN_EMAIL and ADMIN_PASSWORD.
