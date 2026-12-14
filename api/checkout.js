const Stripe = require('stripe');
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const TOURNAMENTS = {
  // Uppsala Chess Festival 2026
  'Weekend 1':        { name: 'Weekend 1 — 7–9 augusti',                         amount: 40000 },
  'Weekend 2':        { name: 'Weekend 2 — 14–16 augusti',                        amount: 40000 },
  'Snabbschack':      { name: 'Snabbschack — 10 augusti',                         amount: 20000 },
  'Chess960':         { name: 'Chess960 — 11 augusti',                            amount: 20000 },
  'Blixt':            { name: 'Blixt — 12 augusti',                               amount: 20000 },
  'Amatör':           { name: 'Amatör — 13 augusti',                              amount: 20000 },
  'Ungdom':           { name: 'Ungdom — 16 augusti',                              amount: 10000 },
  // Uppsala Weekend 2027
  'Feb Weekend 2027': { name: 'Uppsala Februari Weekend 2027 — 19–21 februari', amount: 40000 },
  'Apr Weekend 2027': { name: 'Uppsala April Weekend 2027 — 9–11 april',        amount: 40000 },
  'Maj Weekend 2027': { name: 'Uppsala Maj Weekend 2027 — 21–23 maj',           amount: 40000 },
};

const DEADLINES = {
  'Feb Weekend 2027': '2027-02-19T16:00:00+01:00',
  'Apr Weekend 2027': '2027-04-09T16:00:00+02:00',
  'Maj Weekend 2027': '2027-05-21T16:00:00+02:00'
};
const isClosed = t => DEADLINES[t] && Date.now() >= new Date(DEADLINES[t]).getTime();

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!process.env.STRIPE_SECRET_KEY) return res.status(500).json({ error: 'Stripe is not configured.' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { name, email, club, rating, message, tournaments, lang } = body;

    if (!name || !email) return res.status(400).json({ error: 'Name and email are required.' });
    if (!Array.isArray(tournaments) || tournaments.length === 0) return res.status(400).json({ error: 'Select at least one tournament.' });

    if (tournaments.some(isClosed)) return res.status(400).json({ error: 'Registration closed for the selected tournament.' });

    const lineItems = tournaments.filter(t => TOURNAMENTS[t]).map(t => ({
      price_data: { currency: 'sek', product_data: { name: TOURNAMENTS[t].name }, unit_amount: TOURNAMENTS[t].amount },
      quantity: 1
    }));
    if (lineItems.length === 0) return res.status(400).json({ error: 'No valid tournaments selected.' });

    const origin = req.headers.origin ||
      (req.headers['x-forwarded-host'] ? `https://${req.headers['x-forwarded-host']}` : `https://${req.headers.host}`);

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      line_items: lineItems,
      customer_email: email,
      locale: lang === 'en' ? 'en' : 'sv',
      success_url: `${origin}/success.html?session_id={CHECKOUT_SESSION_ID}&lang=${lang || 'sv'}`,
      cancel_url: `${origin}/cancel.html`,
      metadata: {
        name: name.slice(0, 480),
        email: email.slice(0, 480),
        club: (club || '').slice(0, 480),
        rating: (rating || '').slice(0, 100),
        tournaments: tournaments.join(', ').slice(0, 480),
        message: (message || '').slice(0, 480),
        lang: lang || 'sv'
      }
    });

    return res.status(200).json({ url: session.url });
  } catch (err) {
    console.error('Stripe checkout error:', err);
    return res.status(500).json({ error: err.message || 'Internal error' });
  }
};
