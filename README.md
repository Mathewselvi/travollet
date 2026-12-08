# Travollet

Website and admin panel for a Munnar trip-planning business. Customers enter their dates and group size, then pick a ready-made package, build their own trip (stay, vehicle, experiences, airport/station pickup), or book just one thing (only a stay, only a jeep safari, only a scooter). They see the price and send a **booking request**, with or without an account. There is no online payment: the team confirms by phone or WhatsApp and the customer pays directly (UPI or cash), which the admin records.

## What's inside

**For customers**
- The original Travollet look: full-screen photos, Poppins type, black and gold, scroll animations, and a welcome tour on the first visit
- Home page: a Munnar photo with the title "Discover Munnar with Travollet" and the search card (check-in, check-out, travellers; one bar on laptops), then "Our Services": photo cards for Stays, Jeep Safaris, Packages and Bike Rentals. On phones and tablets the cards slide left in one row, and visitors can also drag or swipe them by hand (the row glides on, holds still for a moment, then slides again; it stands still for visitors who ask their phone for less motion); on laptops they stand side by side. Below: the three travel styles (Basic, Premium, Luxury), which slide and can be dragged the same way on phones, the story section and the photo gallery
- Search results for those dates: packages that fit ("Matches your dates" or "Fits inside your dates") with the total for the group, a "Build Your Own Trip" link with the dates filled in, and stays, experiences and vehicles that can be requested on their own
- No account needed to send a request: name and phone are enough (email optional). Customers with an account see the trip in My Journeys
- Packages: details page, then a booking step with live availability and the total for the group
- "Customize" trip builder: stays filtered by free rooms (or no stay at all), rooms worked out from group size, optional vehicle and how many, experiences on a chosen day (capacity per day), pickup/drop from airport or railway station, live price, trip saved while browsing or logging in, "send this plan on WhatsApp", and a step-by-step guide for first-time visitors (what to do at each step, confirms each choice, "Skip" for the optional ones; closes with ✕ and comes back with "How it works")
- Accounts: email + password or "Sign in with Google", email confirmation, forgot/reset password by email, profile with phone, change password (or add one to a Google sign-in)
- My Journeys: honest statuses (awaiting confirmation / confirmed / expired / cancelled), cancel with the policy shown, printable voucher, messages with the team
- Stays page (every stay, `/stays`), Bikes & Vehicles page (`/vehicles`), FAQ (`/faq`: booking, paying offline, confirmation time, pickups, changes), destinations, experiences, gallery, about, contact form (no account needed), newsletter sign-up, privacy policy, terms, cancellation policy, 404 page
- Chat bubble on every page (WhatsApp and contact options for visitors, messages for signed-in customers), SEO tags, sitemap, works on phones
- Smooth scrolling: phones and tablets use their own touch scrolling; on laptops a light glide follows the mouse wheel or trackpad. Fade-in animations move only opacity and position (the blur-in is kept for laptops), nothing hidden is drawn, and pages work from 320 px phones to wide monitors with tap areas of at least 32 px

**For the owner (`/admin`)**
- Overview of what needs attention: new and expired requests, arrivals this week, unpaid amount, money received this month, new enquiries, unread messages
- Profit this month and where bookings came from (Instagram, Facebook, Meta ads, Google, WhatsApp, referral, walk-in…), with requests, confirmed bookings, value and profit for each
- Your buying price on every stay, vehicle, experience, pickup and package (only admins see it). Each booking keeps its cost when it comes in, so you see the profit per booking and can correct it
- Bookings: confirm / cancel / complete, mark paid (offline), record refunds, private notes, cost and profit, where the customer came from, early checkout, add phone/WhatsApp bookings by hand, one-tap call/WhatsApp to the customer
- Packages (with day-by-day plan, inclusions, "best for"), stays, transport, experiences, destinations, pickup vehicles, with photo upload straight to Cloudinary and blocked dates
- Enquiries, newsletter subscribers, messages, gallery, site images, and business settings (phone, WhatsApp, email, address, social links, Google review link, how long requests hold rooms)
- Site Content → **Home: main banner video**: upload a short video (MP4, MOV or WEBM, up to 100 MB) that plays muted on a loop over the home page banner photo, with a pause button. Cloudinary prepares it within a few minutes; until then, and for visitors who prefer reduced motion or save mobile data, the photo shows. **Remove Video** brings the photo back and deletes the file from Cloudinary
- My Account: your name, how you sign in, change your password (or add one if you sign in with Google), or email yourself a reset link
- Settings → Emails & Google Sign-in: shows whether emails, team alerts, email links and Google sign-in are set up on the server, with a **Send a Test Email** button that explains what is wrong if Gmail refuses

## Tech

React 19 + Vite + Tailwind CSS 4 (`client/`), Node + Express 5 + MongoDB/Mongoose (`server/`), Cloudinary for images, Nodemailer for email, Google Identity Services for sign-in. Both parts deploy to Vercel.

```
client/   website and admin panel (React)
server/   API (Express), with tests in server/tests
e2e/      browser tests for the whole site
docs/     project report
```

## Run it on your computer

Requirements: Node 20 or newer, a MongoDB database (MongoDB Atlas free tier is fine).

```bash
# 1. API
cd server
cp .env.example .env        # then fill in the values (see the comments in the file)
npm install
npm run dev                 # http://localhost:5001

# 2. Website (second terminal)
cd client
cp .env.example .env
npm install
npm run dev                 # http://localhost:5173
```

### Make yourself an admin

Signing up on the website creates a customer account. The admin is the address in `ADMIN_EMAIL` (travollet.in@gmail.com):

- **Sign in with Google** using that address. The admin panel opens straight away. Then add a password in **Admin → My Account** if you also want to sign in with email and password.
- Or, if that address already has an account with a password: use **Forgot password?** on the sign-in page once. The reset link makes it the admin.

Signing up with that address and a password, or confirming it, is not enough on its own: anyone can sign up with someone else's address, so only Google or the reset link (both prove you own the inbox) open the admin panel. When Google makes an account the admin, any password it had is removed and other sessions are signed out.

For an admin with another address, or without Google or email:

```bash
cd server
npm run create-admin -- --email you@example.com --name "Your Name"
```

It asks for a password (at least 12 characters, not shown on screen). It uses the database in `server/.env`, so check that points where you expect. Then log in on the website; admins go straight to `/admin`.

### Google sign-in

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), open the project with the website's OAuth client (type "Web application"), or create one.
2. Under **Authorised JavaScript origins** add the website's address (e.g. `https://travollet-77bt.vercel.app`, and your own domain later), plus `http://localhost:5173` and `http://localhost` for local development. No redirect URIs are needed.
3. In **Google Auth Platform → Audience**, set the publishing status to **In production**. While it says "Testing", only the test users listed there can sign in. In **Branding**, set the app name, logo and support email (travollet.in@gmail.com) that people see when they sign in.
4. Put the client ID in the API's `GOOGLE_CLIENT_ID` (server/.env locally, the API project's environment variables on Vercel). The website asks the API for it, so nothing is needed on the website.
5. Check **Admin → Settings → Emails & Google Sign-in**: "Google sign-in" should say On.

### Emails from travollet.in@gmail.com

Emails go out from the Gmail account in `SMTP_USER`. To send them from travollet.in@gmail.com:

1. Sign in to Google as travollet.in@gmail.com and turn on **2-Step Verification** (Google Account → Security).
2. Open [App passwords](https://myaccount.google.com/apppasswords), create one named "Travollet website" and copy the 16 letters.
3. Set `SMTP_USER=travollet.in@gmail.com` and `SMTP_PASS=` those 16 letters (locally and on the API's Vercel project), and redeploy the API.
4. Press **Send a Test Email** in Admin → Settings. It arrives at the `ADMIN_EMAIL` inbox, or tells you what is wrong.

Until then emails come from the current `SMTP_USER`, and customers' replies still reach `ADMIN_EMAIL`.

### Automatic emails

| Email | To | When |
|---|---|---|
| Request received | guest | they send a request (the team gets its own alert with the phone and WhatsApp link) |
| Booking confirmed | guest, copy to the team | you press Mark Confirmed (with the invoice attached if something was paid) |
| Payment received + invoice PDF | guest, copy to the team | you record a payment |
| Trip reminder | guest, copy to the team | the morning before the trip (or the morning of it, if confirmed late) |
| Request no longer on hold | guest, copy to the team | the morning after a request's hold time ended without a confirmation |
| Cancelled, refund, thank-you | guest, copy to the team | you cancel, record a refund or mark the trip completed |
| Morning summary | team | each morning: trips starting today and tomorrow (with money to collect), check-outs, requests waiting and expired |

Guests sending a request without an account must give an email address. "Copy to the team" is a hidden copy (BCC) to `ADMIN_EMAIL`. Password and sign-up emails are never copied.

The morning emails need `CRON_SECRET` on the API's Vercel project: any long random text (for example the output of `openssl rand -hex 32`). Vercel then calls `GET /api/cron/daily` once a day between 7:30 and 8:30 am Indian time (see `crons` in `server/vercel.json`) and sends that secret, so nobody else can run it. Running it twice never sends anything twice. Admin → Settings shows when it last ran; Vercel's **Settings → Cron Jobs** page has a **Run** button to try it.

## Deploy to Vercel

Create two Vercel projects from this repository:

| Project | Root directory | Environment variables |
|---|---|---|
| API | `server` | everything in `server/.env.example` |
| Website | `client` | everything in `client/.env.example`, with `VITE_API_URL` set to `https://<your-api>.vercel.app/api` (Google sign-in needs nothing here) |

Set the API's `CLIENT_URL` to the website's address. It is used for email links and decides which site may call the API.

### Before going live

1. `JWT_SECRET` is set on the API (a long random value). Without it, logins fail on purpose.
2. `CLIENT_URL`, `ADMIN_EMAIL`, `CRON_SECRET` and the `SMTP_*` settings are set. Booking requests reach you only by email.
3. `CLOUDINARY_*` are set (photo uploads) and the API has `GOOGLE_CLIENT_ID`, the client ID whose "Authorised JavaScript origins" include the website address (see [Google sign-in](#google-sign-in)).
4. Remove old, unused variables: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `VITE_RAZORPAY_KEY_ID`, `VITE_GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
5. Sign in with Google as the `ADMIN_EMAIL` address to open the admin panel, and add a password in **My Account**. Old versions of this repository contained a script with a default password, so treat any older admin's password as known: change it in **My Account**, or with `npm run create-admin` against the live database.
6. Make the GitHub repository private (Settings → General → Danger zone). Deleted files stay in git history.
7. In the admin panel: fill in **Settings**, press **Add Missing Image Slots** once in **Site Content** (this adds the four home service cards: Stays, Jeep Safaris, Packages, Bike Rentals; the Stays and Bike Rentals photos are also the banners of the Stays and Bikes & Vehicles pages), then replace the photos with your own (this includes the About, Contact and Experiences banners), and add stays, vehicles, experiences and at least one package.
8. Read the privacy policy, terms and cancellation policy pages and adjust them to how you actually work (`client/src/pages/legal/`). They are a sensible starting point, not legal advice.

## Day to day in the admin panel

1. A request arrives: you get an email with the customer's phone, a one-tap WhatsApp link and how they found you. The request holds the rooms for 48 hours (change this in Settings). Requests from visitors without an account hold for at most 24 hours.
2. Check with the stay and drivers, then press **Mark Confirmed**. The customer gets a confirmation email with the amount to pay. If the rooms look taken, the panel tells you and lets you confirm anyway after you have checked.
3. Each time the customer pays (an advance by UPI, the balance in cash…), press **Record Payment** and enter the amount. They get a receipt with the invoice PDF (in Travollet green, numbered TRV/26-27/001 and so on, per financial year), and you get a copy. **Invoice** downloads it any time, for example to send on WhatsApp; customers with an account can download it from their booking page too. A payment entered by mistake can be removed in **View Details**.
4. After the trip, press **Mark Completed**. The customer gets a thank-you email with your Google review link, if set.

Phone or WhatsApp bookings: **Bookings → Add Booking**. Choose how they found you, and add your cost if you know it. If you enter the customer's email, the booking appears in their account once they confirm that email address.

### Profit

Fill in **Your Cost** on each stay, vehicle, experience, pickup and package (the B2B price you pay). New bookings then show their profit, and the Overview shows **Profit This Month** from bookings paid this month. Bookings made before you filled in a cost show "Cost not set": open the booking and type the cost if you want it counted.

### Where bookings come from

The website notes how each visitor arrived (an Instagram or Facebook link, Google, WhatsApp, another website) and keeps it for 30 days. For ads, add a tag to the link so they are counted separately:

| Where the link is | Add to the end of your website link |
|---|---|
| Meta ads (Facebook / Instagram) | `?utm_source=meta&utm_medium=paid&utm_campaign=december` |
| Instagram bio or post | `?utm_source=instagram` |
| WhatsApp status or broadcast | `?utm_source=whatsapp` |
| Google ads | Google adds its own tag (`gclid`) automatically |

You can change the source on any booking if the customer tells you otherwise.

## Tests

```bash
cd server && npm test          # 77 API tests on a throwaway in-memory database

cd e2e
npm install
npx playwright install chromium   # once
npm test                          # 110 browser tests: every page, customer and admin journeys, payments and invoices, Google sign-in, My Account, phone layouts, scrolling, the moving home cards (dragging, taps, keyboard), the home page video, the menu bar
```

Neither touches your real database or sends real email. The first run downloads a MongoDB binary (about 100 MB). Browser screenshots are saved in `e2e/.output/screenshots`.

## Notes

- Prices are always calculated on the server from the database; the browser only sends choices.
- Dates are stored as calendar days (UTC midnight) and shown the same everywhere; pickup and drop times are shown in Indian time.
- Requests from the same IP or for the same account are rate-limited (login, sign-up, password reset, contact form, chat, booking requests). Requests without an account are limited to 10 an hour per connection and 5 a day per phone number.
- Buying prices and profit are never sent to customers' browsers; only admin pages can read them.
- Deleting a stay, vehicle, experience or package that bookings use hides it instead, so old bookings keep their details.
- Bookings saved by the old version of the site keep working. Requests from the old site had no hold time, so they show as "Request expired" and hold no rooms. If one is for a trip that is still coming up, it is under **Expired Requests** and you can still confirm it. Older ones are only under **All Bookings**.
