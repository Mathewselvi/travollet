# Travollet: Munnar Trip Planning and Booking Platform

Project report · MERN stack (MongoDB, Express, React, Node.js)

## Abstract

Travollet is a web application for a small travel business in Munnar, Kerala. Visitors enter their dates and group size and then choose a ready-made tour package that fits, build their own trip from stays, vehicles, experiences and airport or railway-station transfers, or book a single item such as a stay, a jeep safari or a scooter. They see the full price and send a booking request, with or without an account. The business confirms each request personally and collects payment offline (UPI or cash), so the platform deliberately handles no card or bank data. An admin panel covers the daily work: confirming requests, recording payments, tracking profit against the business's buying prices and where customers came from, managing what is sold, answering enquiries and messages, and editing the website's contact details, photos and home page video. The system checks availability per night for rooms and vehicles and per day for activities, calculates every price on the server, and is protected by authenticated, rate-limited and validated APIs. Each payment the team records (an advance, then the balance) sends the customer a receipt with a PDF invoice, and a daily job sends trip reminders, tells guests when an unconfirmed request stops being held, and gives the team a morning summary. It is covered by 77 automated API tests and 110 automated browser tests.

## 1. Problem

Munnar receives millions of domestic visitors a year, and most of them piece a trip together from hotel websites, taxi phone numbers and activity operators. Small local operators, in turn, take bookings over the phone and WhatsApp with no shared record of what is already booked. Travollet gives the customer one place to plan and request a whole trip, and gives the operator one place to confirm and track it.

## 2. Objectives

1. Let a customer request a complete Munnar trip (stay, transport, experiences, pickup), or just one part of it, in a few steps, with the price shown before they ask and no account required.
2. Avoid double-booking: count rooms and vehicles per night and activity places per day, and hold rooms for a limited time while a request is being confirmed.
3. Work without an online payment gateway, so a new business can operate before it registers for GST or a gateway.
4. Give the owner a simple admin panel usable from a phone, showing profit per booking and per month and which channels bring customers.
5. Keep customer data safe and the system resistant to common attacks.

## 3. Scope

Included: public website, customer accounts, booking requests, admin panel, email notifications, image management, contact enquiries and messaging.

Deliberately excluded: online payments (payments are recorded by the admin), inventory sync with third-party booking sites, and multiple languages.

## 4. Users and main flows

| User | What they do |
|---|---|
| Visitor | Searches by dates and group size; browses packages, stays, experiences and destinations; plans a trip; sends a booking request with name and phone only; sends a contact enquiry |
| Customer | Signs up (email or Google), sends booking requests, follows their status, cancels, messages the team |
| Admin | Signs in with Google or a password; confirms or cancels requests, records payments and refunds, adds phone bookings, sets buying prices and sees profit and booking sources, manages the catalogue, enquiries, messages, photos and settings; changes their password in My Account |

Booking lifecycle: *draft → request (holds rooms for 48 hours, configurable) → confirmed → completed*, or *cancelled* at any point allowed by the rules. Requests from visitors without an account hold for at most 24 hours. A request that is not confirmed in time stops holding rooms and shows as "Request expired"; requests saved by the previous version of the site, which had no hold time, are treated the same way. Confirming re-checks availability.

## 5. Architecture

- **Client:** React 19 single-page app built with Vite and styled with Tailwind CSS 4, in the original Travollet design (Poppins type, black and gold, full-width photography, scroll animations). Pages load on demand (code splitting), so visitors never download the admin panel.
- **Server:** Node.js with Express 5, exposing a JSON REST API. Mongoose models over MongoDB Atlas.
- **External services:** Cloudinary (images and the home page video, uploaded directly from the browser with a server-signed request), an SMTP provider (email), Google Identity Services (sign-in).
- **Hosting:** two Vercel projects (static site and serverless API). Request counters for rate limiting are stored in MongoDB so limits work across serverless instances.

## 6. Data model

| Collection | Purpose |
|---|---|
| User | Customers and admins: name, email, phone, password hash, Google link, email-confirmation and reset tokens (hashed), session version |
| Package | A booking: customer snapshot (also for guests without an account), optional stay and rooms, transport and number of vehicles, activities with their day, dates, pricing breakdown, cost (admin only), source channel and campaign, status, request expiry, payment status and date, notes |
| TourPackage | Ready-made trips: price per person, duration, stay, transport, activities, day-by-day itinerary, inclusions, exclusions, who it suits |
| Stay / Transportation / Sightseeing | What is sold, with capacity (rooms, vehicles, places per day), blocked dates and the buying price (hidden from public queries) |
| AirportTransfer | Pickup/drop vehicles and prices |
| Destination, Gallery, SiteContent | Website content |
| Settings | Business contact details and the request hold time |
| Enquiry, Message, Subscriber | Contact-form enquiries, customer–team messages and newsletter sign-ups |
| RateLimit | Short-lived request counters (deleted automatically) |

## 7. Features

**Customer side:** first-visit welcome tour, a dates-and-travellers search on the home page with a results page (packages that fit the dates, a pre-filled trip builder, and single stays, experiences and vehicles to request on their own), requests without an account, service cards on the home page (Stays, Jeep Safaris, Packages, Bike Rentals; a moving row on phones), travel styles on the home page, a Stays page, a Bikes & Vehicles page, an FAQ page, packages with live availability and group totals, package requests in two steps, a trip builder with live pricing and per-day activity choice and a step-by-step guide for first-time visitors, saved progress across login, email and Google sign-in, email confirmation, password reset, profile and password change, My Trips with cancellation, printable booking voucher, messages, chat bubble with WhatsApp shortcuts, contact form, newsletter sign-up, legal pages, 404 page, SEO tags and sitemap.

**Admin side:** dashboard of pending work and money, profit this month and bookings by source channel, buying price on every item with margin shown, booking management (confirm, cancel, complete, mark paid, refund, notes, cost and profit, source, early checkout, manual phone bookings), catalogue management with direct photo upload and blocked dates, enquiries, newsletter subscribers, messages, gallery, site images, the home page banner video and business settings.

### Trip planner guide

First-time visitors on the trip planner get a guide card that walks through six steps: dates, stay, transport, experiences, pickup, and sending the request. It explains one step at a time, when it is needed, rather than a tour up front: each step says what to do, the matching part of the page is outlined in gold, a choice is confirmed where it was made ("Tea Valley Homestay added · 1 room for 2 travellers"), and optional steps can be skipped. A progress bar shows the whole process at a glance. The guide starts at the first step not yet done (a visitor coming from the search already has dates), floats bottom-left on laptops and above the price bar on phones, steps aside on phones once the trip summary is on screen, and stays closed once dismissed ("How it works" brings it back).

### Smooth scrolling and phone layouts

Scrolling was measured on a production build with Chrome's performance tracing: a simulated phone (390 × 844, processor slowed 4×, touch swipes) and a laptop (1440 × 900, processor slowed 2×, mouse wheel). Every customer page was also checked at ten widths from 320 to 1920 px for content running off the screen, clipped or spilling text, text under 11 px, tap areas under 32 px, and form fields small enough to make iPhones zoom in. Changes:

- Phones and tablets scroll with their own touch scrolling. The smooth-scroll script (Lenis) runs only with a mouse or trackpad, and follows the wheel closely instead of playing a fixed 1.2-second glide after every wheel movement.
- Fade-in sections animate only opacity and position, which the graphics chip handles without repainting. The original blur-in is kept on laptops, and a section that has appeared no longer keeps a filter layer.
- Nothing invisible is drawn: the closed phone menu (a full-screen background blur) is hidden properly, and small labels over photos use a solid tint instead of blurring what is behind them.
- The scrolling "#LET THE TRAVEL BEGIN" strip draws only the copies a screen needs (usually 4 instead of 10, same look and speed); the old strip was about 20,000 px long.
- Banner titles no longer slide under the logo on small or landscape phones (the banner grows instead), the card overlapping the category banner no longer covers the budget, and tablets show the travel-style text that laptops reveal on hover.
- Footer links and small text buttons have tap areas of at least 32 px without moving anything, no text is smaller than 11 px, the stay page's fields use 16 px text so iPhones do not zoom, and long place names wrap on 320 px screens.

Measured results (production builds before and after, same pages, same scroll gestures):

| | Before | After |
| --- | --- | --- |
| Phone: frames slower than 20 ms, across 12 pages | 10 | 0 |
| Phone: dropped frames | 5 | 2 |
| Phone: main-thread style, layout and paint work | 651 ms | 292 ms |
| Phone: layers needing an extra drawing pass, per frame (average) | 2.9 | 1.8 |
| Laptop home page: frames where the wheel glide waited on the page, out of about 300 | 113 | 0 |
| Laptop: dropped frames | 2 | 0 |
| Layout checks at ten widths (290 page views): small tap areas, tiny text, zooming fields, spilling text | 1,609 | 0 |

One counter rose on phones: frames presented while a fading section or an image arrived a frame late went from 19 to 43. The scroll keeps moving in those frames; without the blur, Chrome gives each section its own layer for the moment it fades in instead of blurring it on every frame.

### Home page design

In December 2026 the owner supplied a mockup of the home page for laptop and phone, keeping the site's typeface (Poppins). The top of the page now shows a Munnar tea-estate photo with the line "Munnar, Kerala", the headline "Discover Munnar with Travollet" and a cream search card: one bar on laptops, a stacked card on phones (dates side by side, travellers, a full-width Search button). A tap anywhere on a date field opens the date picker. On screens narrower than 360 px the field icons are hidden so that a chosen date fits. At the owner's request the banner has no scroll hint or tagline under the search card.

The banner can also play a short video, uploaded in Admin → Site Content. The admin's browser sends it straight to Cloudinary, and the signed upload asks Cloudinary to make two MP4 versions without sound in the background: full HD for laptops and tablets, 720p for phones. Making them in the background matters on the free plan, which only converts videos under 40 MB on request. The video starts loading only after the banner photo has loaded, plays muted on a loop, and fades in over the photo once it is really playing (`useHeroVideo.js`). The photo therefore stays the first thing visitors see, and it remains whenever the video cannot play, for example while Cloudinary is still preparing a new upload (it answers 423 until then). A small pause button appears in the corner, the video rests while scrolled out of view, and visitors who prefer reduced motion or have data saver on see only the photo. Replacing or removing the video deletes the old file from Cloudinary. The website's Content-Security-Policy lets videos play from Cloudinary only (`media-src`), and the API accepts only Cloudinary video addresses for the slot.

Below it, "Our Services" offers four photo cards (Stays, Jeep Safaris, Packages, Bike Rentals) leading to the Stays page, Experiences, Packages and the new Bikes & Vehicles page. On phones and tablets the cards move left in one continuous row: the four cards are rendered twice and the row moves by exactly one set every 34 seconds, so the loop has no visible jump. The motion is a Web Animation of `transform` (`useMovingRow.js`), so the graphics chip moves the row without repainting it, and visitors can also drag it by hand: a drag moves the animation's clock with the finger or mouse, a flick glides on and slows down, and the slide resumes 2.5 seconds later. The row uses `touch-action: pan-y`, so swipes up and down still scroll the page; a drag never opens a card, while a tap does. The row pauses while it is touched, hovered, focused from the keyboard (the focused card is brought fully into view) or off screen (an IntersectionObserver). With the "reduce motion" setting it stands still and can be swiped sideways. The second set is hidden from screen readers and keyboard focus. On laptops the four cards stand side by side. The three travel styles further down use the same moving row on phones; tablets and laptops show them side by side.

The navigation bar was restyled to match the mockup on every page: links in normal case, the current page underlined, a "Start Journey" pill, and a round menu button on phones. Because the menu now has more links, the full bar appears from 1024 px for visitors who are not signed in and from 1280 px for signed-in visitors, whose bar also carries Dashboard, their name and Logout. Below those widths the menu button is used.

Three pages were added: Stays (`/stays`), Bikes & Vehicles (`/vehicles`) and an FAQ (`/faq`), whose eight answers take the confirmation time from the hold time in Settings. They reuse the existing banner and card components. Four new slots in Site images hold the card photos; the Stays and Bike Rentals photos are also the banners of the two listing pages.

### Sign-in, passwords and the admin email

Customers sign in with an email and password or with Google, confirm their address from an emailed link, reset a forgotten password by email and change it on their profile; a customer who signed up with Google can add a password there too. The admin panel has the same in **My Account**, which also offers "Email me a reset link" for an admin who signed in with Google and no longer knows the old password.

The business's admin address (travollet.in@gmail.com) is configured on the server as `ADMIN_EMAIL`. Booking requests, cancellations, enquiries and chat alerts go there, pressing Reply on those alerts answers the customer, and customers' replies to the site's emails reach that address even while the emails are sent from another Gmail account. An account with that address becomes an admin only when its owner proves the address is theirs, by signing in with Google or with a password-reset link. Signing up with the address, or confirming it, is deliberately not enough: someone else could sign up with the business's address first, and if the owner then clicked the confirmation email, that person's password would open the admin panel. For the same reason, when a Google sign-in makes an account the admin, any earlier password is removed and every other session is signed out; the owner adds a new password in My Account.

Google sign-in uses Google's own button and ID tokens, which the API checks against its client ID. The website asks the API for that ID instead of having its own copy, so the two can never disagree, and Google's script now loads only on the sign-in and register pages. Admin → Settings shows whether emails, team alerts, email links and Google sign-in are set up on the server and can send a test email, which explains the usual Gmail problem (a refused sign-in needs an app password).

## 8. Availability, pricing and profit

- Rooms: a stay has a number of rooms and a capacity per room. The rooms a group needs are worked out from its size. For each requested night, rooms already held by confirmed bookings and unexpired requests are counted, and the peak night decides whether the request fits.
- Vehicles: counted per day the same way.
- Activities: each activity in a booking has a day, and places are counted per activity per day against its daily limit.
- Blocked dates on stays, vehicles and activities are respected.
- Prices are always calculated on the server from the database (nights × rooms × nightly rate, plus days × vehicles × daily rate, activities and transfers). The browser never sends a price.
- When a request is made, the server also adds up the buying prices of what was booked and stores the total with the booking, visible only to admins. If any item has no buying price, the cost is left empty rather than guessed. Profit is the booking total minus that cost; the monthly profit counts bookings paid that month.

### Where customers come from

The website reads the tags on the link a visitor arrives on (`utm_source`, `utm_medium`, `utm_campaign`, and the click IDs Google and Meta add) or, failing that, the site they came from, and keeps the latest tagged visit in the browser for 30 days. Each request carries it to the server, which sorts it into a channel: Meta ads, Instagram, Facebook, Google ads, Google search, WhatsApp, referral, another website, or direct. Phone bookings get their channel from the admin. Only the referring site's address is kept, not the full page address.

## 9. Security

- Passwords hashed with bcrypt; login tokens (JWT) carry a version number so a password change or reset signs out every other device.
- Sign-up can never create an admin. Admins are created with a command-line script, or are the owner of the `ADMIN_EMAIL` address proving it with Google sign-in or a password-reset link; confirming the address alone is not enough, and a Google promotion removes any earlier password and signs out other sessions.
- Google sign-in verifies Google ID tokens against the app's own client ID, which the website receives from the API so the two always match.
- Every write endpoint checks ownership or admin role and accepts only whitelisted fields.
- Rate limits on login, sign-up, password reset, contact form, chat, price checks and booking requests (requests without an account: 10 an hour per connection and 5 a day per phone number).
- Buying prices are excluded from every public query at the database level, so a mistake in a public route cannot leak them.
- Single-use, hashed, expiring tokens for password reset and email confirmation; reset emails do not reveal whether an account exists.
- Strict CORS (only the configured website), security headers on API and website, a Content-Security-Policy on the website, and HTML-escaped emails.
- No payment data is collected or stored.

## 10. Testing

- **API:** 77 automated end-to-end tests on an in-memory MongoDB covering accounts (including Google sign-in with a stand-in for Google's token check, and the admin-address rules: signing up with it does not make an admin, even once confirmed; Google sign-in or a reset link does, and Google removes the earlier password and signs out the earlier session), the setup check and test email, reply addresses on emails, availability, pricing, bookings (including bookings saved by the previous version of the site), single-item and guest requests, buying prices hidden from customers, profit and source reports, admin actions, settings, enquiries, newsletter sign-ups, uploads, the home page video (only Cloudinary videos are accepted, the upload signature asks for the two sizes and covers every setting sent, and a replaced or removed video is deleted from Cloudinary, never one from another account), chat permissions, payments and invoices (advance and balance, overpayment refused, one invoice number per booking numbered per Indian financial year, amounts in words in lakhs and crores, the PDF only for admins and the booking's own customer, refunds, private notes never sent to customers), the daily job (refused without the secret, reminders, expired-request emails and the team summary sent once even when it runs twice) and error handling (`server/tests`). No test calls a real outside service.
- **Browser:** 110 automated tests in headless Chromium covering every public page (including Stays, Bikes & Vehicles and the FAQ, whose answers must show the confirmation time from the settings), the first-visit welcome tour, the full customer journeys (search by dates, package request with sign-up in the middle, custom trip, requests without an account for a jeep safari, scooters, a trip without a stay and a package, the trip planner guide on a laptop and a phone, cancellation, messages, contact form, newsletter, password reset), cost, profit and source in the admin panel, the admin workflow (including recording an advance and the balance, the receipt email with its invoice, and downloading the invoice as the admin and as the customer), Google sign-in through a stand-in Google button (a customer lands on their dashboard; the admin address opens the admin panel, even in a tab where a customer had just signed out), My Account (adding a password to a Google sign-in, changing it, the old password refused afterwards), the Emails & Google Sign-in check with its test email, phone layouts (no sideways scrolling, no fields that make iPhones zoom, tap areas of at least 32 px), scrolling (touch scrolling on phones, smooth wheel scrolling on laptops, no filters left on sections that have faded in), and the home page's moving rows of cards (each service card opens the right page; on phones the service cards and the travel styles each move left in one row whose extra copies stay hidden from screen readers and the keyboard; a finger drags them both ways, a flick glides on, the row holds still and then slides again, a drag opens nothing while a tap opens the card, swiping up over them still scrolls the page, and keyboard focus brings each card fully into view; still and swipeable when the phone asks for less motion; on a tablet the service cards move and follow a finger while the travel styles stand side by side; on laptops both stand side by side), the home page video (the admin's upload goes to Cloudinary signed for a video with the two sizes requested, the preview waits while Cloudinary prepares it and then starts by itself, the video fades in muted on a loop, the pause button stops and restarts it, it rests while scrolled away, phones get the 720p version, reduced motion, data saver or a video that is not ready leave just the photo, and removing it brings the photo back; the test video is made by the browser itself), and the menu bar (it never runs off the screen or into the logo, even signed in with a long name and a trip in progress, and turns into the menu button where it would not fit). They fail on any JavaScript error, React warning or failed API call (`e2e/`).
- **Static checks:** ESLint reports no problems; `npm audit` reports no known vulnerabilities in any package.

## 11. Limitations and future work

1. Online advance payments through a payment gateway once the business is registered (Udyam/GST).
2. Phone-number (OTP) sign-in, which many Indian travellers prefer.
3. Customer reviews shown on the site, and Malayalam, Tamil and Hindi versions.
4. Multi-destination Kerala circuits (Munnar, Thekkady, Alleppey).
5. Server-side rendering for better search ranking of package and destination pages.

## 12. Conclusion

Travollet turns a phone-and-WhatsApp travel business into a structured one without forcing online payments on a business that is just starting. Customers get clear prices and a simple request flow; the owner gets one place to confirm, track and get paid for every trip. The system is tested end to end and built to be safe to run in production.
