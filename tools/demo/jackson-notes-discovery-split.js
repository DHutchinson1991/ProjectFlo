#!/usr/bin/env node
/**
 * Thin Jackson’s 1st Birthday project/inquiry Notes to conversation/decisions only,
 * and fill the studio Discovery Call questionnaire with the structured facts that
 * previously lived in the notes wall.
 *
 * Usage:
 *   node tools/demo/jackson-notes-discovery-split.js --api-url https://projectflo-api.vercel.app --project-id 2 --inquiry-id 2
 *   node tools/demo/jackson-notes-discovery-split.js --api-url http://localhost:3002 --project-id 335 --inquiry-id 672
 *
 * Auth: PROJECTFLO_EMAIL / PROJECTFLO_PASSWORD, or NEXT_PUBLIC_DEV_LOGIN_* / defaults.
 * Never prints passwords or tokens.
 */

'use strict';

const DEFAULT_BRAND_ID = 1;

/** Conversational / decision notes only — no guest count, address, dates, package or price. */
const CONVERSATION_NOTES = [
  'Temporary booking email routes to Dan at info@dhutchinson.co.uk. Dan will confirm when client communications can be enabled.',
  '',
  'Enquiry: WhatsApp from Dave on 2025-09-29 (returning client after Dylan’s first birthday).',
  'Planning call: Requested for the evening of 2026-02-28; Dave preferred after 18:00; exact call time shifted that evening.',
  'Access note: Dave requested the crew vehicle registration for the venue parking list.',
  'Acceptance: Dave agreed by WhatsApp on 2025-12-06 at 15:42 UK time. Separately signed contract unverified — signature fields left blank.',
  'Optional extras (discussed only, outside the agreed package): additional £25 scene; “journey to one” montage using family photos.',
  'Crew note: Corri was proposed for photography; attendance unverified.',
].join('\n');

const DISCOVERY_RESPONSES = {
  opening_notes: 'Studio fill from booking notes after the planning call and shoot. Retrospective for Jackson’s 1st Birthday (returning clients).',
  venue_story:
    'Memoirs Banqueting, 2 Bradford Place, Walsall, WS1 1PL. Familiar family venue — also hosted Dylan’s baby shower — chosen again for Jackson’s first birthday.',
  couple_story:
    'Parents Dave Bishop (primary booker) and Polly Braich, customer account Polly & Dave. Birthday person: Jackson, turning one. Older brother Dylan. Returning clients — Dan and Andy previously covered Dylan’s first birthday.',
  most_excited:
    'Jackson’s entrance, party games with the entertainers, Happy Birthday and cake cutting, family interactions with both boys, and recorded messages Jackson can watch when he is older.',
  must_have_shots:
    'Entrance; Mickey and Minnie meet-and-greet; games (pass the parcel, Simon Says, children’s dancing, Hokey Cokey, limbo, sweet hunt, balloon swords, glitter tattoos); Happy Birthday song; cake cutting; Polly and Dave with both boys; messages from Polly, Dave, Dylan, grandparents and uncle; friends’ short wishes; Dave dancing and the conga.',
  camera_comfort: 'Comfortable but not camera-obsessed',
  style_preferences: ['Documentary / natural', 'Storytelling / narrative'],
  solution_notes:
    'Build-your-own coverage agreed at £500: videographer ~4h, photographer ~4h, two edited real-time scenes, two montages, edited photographs (historical quote said 50; delivery checklist 200), intro in the style of Dylan’s film. Client film preference ~10 minutes (~9 minutes internal). Planned coverage 14:00–19:00; Dayline recorded 14:55:48–19:48:59. Deposit paid via PayPal; balance preference on event day.',
  budget_fit: 'Comfortably within budget',
  final_questions:
    'Parking list needs crew vehicle registration. Optional extras remain unbooked. Delivery still open for the film and the 200 edited photographs via download link.',
};

const DISCOVERY_SENTIMENT = {
  first_impression: 'Warm',
  energy_level: 'Enthusiastic',
  who_on_call: ['Both partners'],
  connection_quality: 'Strong',
  couple_dynamic: 'Both engaged',
  communication_style: 'Storytellers',
  emotional_temperature: 'Excited & chatty',
  wedding_vibe: ['Party', 'Relaxed'],
  vision_clarity: 'Crystal clear',
  excitement: 'High',
  style_match: 'Perfect fit',
  must_haves: ['Entrance', 'Cake & birthday song', 'Family messages', 'Party games'],
  inspiration_sources: ['Other films', 'Word of mouth'],
  decision_readiness: 'Ready to book',
  budget_comfort: 'Comfortable',
  package_reaction: 'Love it',
  price_sensitivity: 'Value-focused',
  flexibility_signal: 'Open to customise',
  booking_likelihood: 'Very likely',
  red_flags: 'None',
  urgency: 'No rush',
  blocking_factor: 'None',
};

function parseArgs(argv) {
  const options = {
    apiUrl: process.env.PROJECTFLO_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3002',
    brandId: DEFAULT_BRAND_ID,
    projectId: null,
    inquiryId: null,
    dryRun: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--api-url') options.apiUrl = argv[++i];
    else if (arg === '--brand-id') options.brandId = Number(argv[++i]);
    else if (arg === '--project-id') options.projectId = Number(argv[++i]);
    else if (arg === '--inquiry-id') options.inquiryId = Number(argv[++i]);
  }
  return options;
}

function credentials() {
  const email =
    process.env.PROJECTFLO_EMAIL ||
    process.env.NEXT_PUBLIC_DEV_LOGIN_EMAIL ||
    'info@dhutchinson.co.uk';
  const password =
    process.env.PROJECTFLO_PASSWORD ||
    process.env.NEXT_PUBLIC_DEV_LOGIN_PASSWORD ||
    'ProjectFloDev!';
  return { email, password };
}

async function request(apiUrl, path, { method = 'GET', token, brandId, body } = {}) {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(brandId != null ? { 'X-Brand-Context': String(brandId) } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!response.ok) {
    const message = data && typeof data === 'object' ? data.message || JSON.stringify(data) : text;
    throw new Error(`${method} ${path} → ${response.status}: ${message}`);
  }
  return data;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help || options.projectId == null || options.inquiryId == null) {
    console.log(`Usage: node tools/demo/jackson-notes-discovery-split.js --project-id <id> --inquiry-id <id> [--api-url <url>] [--brand-id 1] [--dry-run]`);
    process.exit(options.help ? 0 : 1);
  }

  const { email, password } = credentials();
  console.log(`API ${options.apiUrl}`);
  console.log(`Brand ${options.brandId}; project ${options.projectId}; inquiry ${options.inquiryId}`);
  console.log(`Login as ${email}`);

  if (options.dryRun) {
    console.log('Dry run only — no writes.');
    console.log('Conversation notes length:', CONVERSATION_NOTES.length);
    console.log('Discovery response keys:', Object.keys(DISCOVERY_RESPONSES).join(', '));
    return;
  }

  const login = await request(options.apiUrl, '/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  const token = login.access_token || login.token;
  if (!token) throw new Error('Login succeeded but no access token was returned');

  const project = await request(options.apiUrl, `/api/projects/${options.projectId}`, {
    token,
    brandId: options.brandId,
  });
  const projectName = project.project_name || project.name;
  if (!/jackson/i.test(String(projectName || ''))) {
    throw new Error(`Refusing to rewrite project ${options.projectId} — name is "${projectName}"`);
  }
  if (Number(project.inquiry_id) !== Number(options.inquiryId)) {
    throw new Error(
      `Project inquiry_id ${project.inquiry_id} does not match --inquiry-id ${options.inquiryId}`,
    );
  }

  await request(options.apiUrl, `/api/projects/${options.projectId}`, {
    method: 'PUT',
    token,
    brandId: options.brandId,
    body: { notes: CONVERSATION_NOTES },
  });
  console.log('Updated project conversation notes');

  await request(options.apiUrl, `/api/inquiries/${options.inquiryId}`, {
    method: 'PUT',
    token,
    brandId: options.brandId,
    body: { notes: CONVERSATION_NOTES },
  });
  console.log('Updated inquiry conversation notes');

  const template = await request(
    options.apiUrl,
    '/api/inquiry-wizard/templates/active?stage=DISCOVERY_CALL',
    { token, brandId: options.brandId },
  );
  if (!template?.id) throw new Error('No active DISCOVERY_CALL template for this brand');

  const existing = await request(
    options.apiUrl,
    `/api/inquiry-wizard/submissions/by-inquiry/${options.inquiryId}?stage=DISCOVERY_CALL`,
    { token, brandId: options.brandId },
  );

  const payload = {
    responses: DISCOVERY_RESPONSES,
    sentiment: DISCOVERY_SENTIMENT,
    call_notes:
      'Studio retrospective fill from the previous notes wall after the planning call (evening of 2026-02-28) and the filmed event.',
    status: 'completed',
  };

  if (existing && typeof existing === 'object' && existing.id) {
    await request(options.apiUrl, `/api/inquiry-wizard/submissions/${existing.id}`, {
      method: 'PATCH',
      token,
      brandId: options.brandId,
      body: payload,
    });
    console.log(`Updated discovery submission #${existing.id}`);
  } else {
    const created = await request(options.apiUrl, '/api/inquiry-wizard/submissions', {
      method: 'POST',
      token,
      brandId: options.brandId,
      body: {
        template_id: template.id,
        inquiry_id: options.inquiryId,
        ...payload,
      },
    });
    console.log(`Created discovery submission #${created.id}`);
  }

  const verify = await request(
    options.apiUrl,
    `/api/inquiry-wizard/submissions/by-inquiry/${options.inquiryId}?stage=DISCOVERY_CALL`,
    { token, brandId: options.brandId },
  );
  const responseKeys = Object.keys((verify && verify.responses) || {});
  console.log(`Verified discovery status=${verify?.status}; response keys=${responseKeys.length}`);
  console.log('Done.');
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
