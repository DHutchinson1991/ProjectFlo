# Inquiry Column 1 plan

Recorded 14 Nov 2026. No Column 1 redesign is in the product yet. Availability and Package stay in their columns. The discovery questionnaire is not rebuilt.

## Decisions

**Customer snapshot.** The paragraph rewrites itself when a new inquiry or discovery answer is saved. A manual edit freezes that version. **Update from latest answers** warns, then regenerates from current answers and returns the snapshot to automatic updates. The text never invents people, personalities, or confirmed requirements. With no AI, it is a short sentence built only from answers that exist. A thin inquiry says who they are and which event they are planning, and names what is still unknown.

**Venue.** In Column 1 the interactive map sits above the venue photograph. Both are visible together when that information exists. There is no photo/map switch. Ceremony and reception can each be an approximate area, a verified venue, or unknown. An unknown venue stays empty.

**Automatic location intelligence.** The Locations Library is the only venue record. A new or changed location starts research. Opening the inquiry does not. Results are cached. **Refresh Information** fills empty fields and can suggest a change to older researched text. It does not replace a studio correction. The customer’s own words stay on the inquiry. Verified facts stay on the library row inquiries and projects already share. There is no second venue database. AI may summarise text that a source already stated. It does not choose the venue and it does not invent a name, pin, photograph, website, facility, or filming rule. If the lookup fails, the inquiry keeps the location the customer gave.

**Approved additions.**

1. An existing library row is reused. Missing photograph, description, and website are still looked up. A second row is not created.
2. One map result is not a verified venue. Names, addresses, postcodes, and coordinates are compared. A pin more than 500 metres away, including the Combermere Abbey difference, is flagged. The studio pin stays. Conflicting coordinates are not certified.
3. The library accepts a studio photograph when the studio confirms permission. The file stores who provided it. A Commons photograph is used only with an allowed licence. Otherwise the page shows a placeholder.
4. Research writes the library row and the inquiry link. It does not rewrite project location slots, agreed booking text, or historical projects.

## What the page owns today

| Surface | Owns | Does not receive |
|---|---|---|
| Inquiry header | Agreed next step and follow-up date from the questionnaire | The written story |
| Column 1 Event card | Intake event, one venue, guest range, confirmed headcount, special requests, partner or birthday name | Discovery answers |
| Column 2 | Crew and equipment availability | — |
| Column 3 | Package, estimate, discovery appointment | Questionnaire notes |
| Discovery tab | The five-part record, story card, and sales card | — |
| Locations library | Name, address, coordinates, notes, rooms, floor plans | Photograph, website, researched description |
| Project | Client, contact, date, confirmed headcount, inquiry notes, package snapshot, schedule including location slots, link back to the inquiry | Discovery answers and a customer snapshot |

The Event card’s “Discovery Call” line is only whether they asked to book a call. Ceremony is preferred when a schedule slot exists. Reception is collected in the wizard (`reception_same_place`, and a second place when they said no) and is not shown on the card. Opening an inquiry currently geocodes a saved address that has no coordinates, and that geocode keeps only the first hit. That page-open call is replaced by the change-triggered lookup below. It is not left running alongside it.

Discovery answers that describe the customer: venue story, their story, what they are most excited about, must-have moments, camera comfort, film style, and the vibe they selected. Sales notes that stay on the Discovery tab: first impression, budget fit, objections, likelihood, red flags, and the rest of the close. The header already shows the agreed next step, so Column 1 does not repeat it as a task.

The questionnaire script speaks as if every inquiry is a wedding. A birthday still uses it. That wording is a later questionnaire pass, not a new form.

A booked project can be opened from `inquiry_id`. The original submission stays on the inquiry. Guest range is replaced on the project when a confirmed headcount exists. Signed contracts and existing projects are not rewritten.

## Proposed behaviour

Column 1 grows downward inside the current first column:

1. Customer snapshot, with Edit and Update from latest answers.
2. Event overview, keeping today’s date states, guest estimate, and confirmed headcount.
3. Venue profile. Map, then photograph. Ceremony, and reception when it is a different place. Empty when unknown.
4. Planning priorities from customer-written answers and selected preferences. Wishes stay wishes. Sales impressions stay off this column.

Automatic text is rebuilt from a fixed list of present facts. Missing answers are omitted, not guessed. AI may later write the same facts more smoothly, and only while the snapshot is still automatic. A manual version is never replaced by that pass.

The project page reads the same snapshot and the customer priorities through the source inquiry. It does not copy sales notes into proposals, contracts, or crew-facing documents. Film scenes and coverage stay with Agent 2.

## Location intelligence

Checked against the code and against live OpenStreetMap and Wikimedia responses on 14 Nov 2026. Not built.

### What already exists

| Job | Service today | Limit |
|---|---|---|
| Search while typing a venue | Photon at `photon.komoot.io`, UK Midlands bias, used by the wizard | Public instance, first-screen suggestions, not a verified record |
| Turn an address into a pin | Nominatim search. `geocodeAddress` keeps the first hit only | Public instance. The first hit is often the wrong place |
| Reverse a pin to an address | Nominatim reverse | Same public instance |
| Draw a map | Leaflet with `tile.openstreetmap.org`, attribution already set, on the wizard and the library. The inquiry card uses an OpenStreetMap embed | Inquiry embed is not the interactive Leaflet map |
| Store a venue | `locations_library`: name, address, lat/lng, `EXACT` or `APPROXIMATE`, contacts, capacity, notes, rooms | No photograph, website, source, or licence |
| Reuse a venue | A schedule slot’s `location_id` points at that row. Conversion moves the slots onto the project | The inquiry’s own venue text is not that link |
| Summarise text | LM Studio through `GemmaService` | Used for activity planning. Not wired to venues |

Writing a pin onto a linked library row currently forces `precision: EXACT` and can replace the name and first address line. Research must not use that path. A studio-verified pin stays where the studio put it.

### What is missing, and the source for each

| Missing piece | Provider | Cost | Licence and attribution |
|---|---|---|---|
| Classify an area versus a venue, and return several candidates | Nominatim search with `featuretype` and `extratags`. Already the geocoder above | £0. At most one request per second. Cache every result. Identify the app in the User-Agent. No bulk use of the public server | OpenStreetMap data, ODbL. Show “© OpenStreetMap contributors” on the map and beside a fact taken from OSM |
| Place suggestions | Keep Photon for typing. Do not treat a Photon hit as verified | £0 on the public server, which is for light use. A busy studio later runs Photon itself. The software is Apache-2.0 | Same ODbL attribution as OSM |
| Interactive map tiles | Keep Leaflet and `tile.openstreetmap.org` | £0 at studio volume, with attribution. A public tile server is not a bulk CDN | Leaflet is BSD-2-Clause. Tiles need “© OpenStreetMap contributors” |
| Photograph | Wikimedia Commons API, one file at a time, only when the licence is public domain, CC0, CC BY, or CC BY-SA | £0. Store the file page, author, and licence | Show the author, the licence, and a link to the file page. A changed image stays under that licence. Skip any other licence |
| Official website and short description | Only an OSM `website` / `contact:website` tag, or `description`, returned with the place | Included in the Nominatim lookup | Quote the tag. If the tag is absent, the field stays empty |
| Filming notes | The library notes the studio already wrote | None | A sourced sentence can be shortened by LM Studio. An empty note stays empty |
| Optional wording | LM Studio, local, on text already stored from the sources above | No extra API fee | The summary is labelled as a summary. The source sentence remains the fact |

No other image search. A picture on a venue’s own website is not treated as reusable.

### Three results

**Approximate area.** The customer named a county, town, or district. Nominatim must return a `boundary` or `place` such as a town, city, or administrative area. The map fits that bounding box, is labelled approximate, and has no building pin and no photograph. “Telford Services” is a highway and is discarded. “Telford Estate” is a suburb in Shrewsbury and is discarded when the named place is the town.

**Verified venue.** One library row matches the name and postcode, or the library has nothing and exactly one OSM place of a building, amenity, tourism, or leisure type matches. The library row gains only fields the source actually returned. The inquiry slot links to that row with `location_id`.

**Ambiguous.** More than one library row or more than one OSM place fits. Column 1 lists the candidates and keeps the customer’s words. Nothing is marked verified until the studio picks one.

**Unknown.** No area and no place. The block stays empty.

### Worked examples from the live lookup

**Telford, an approximate area.** An ordinary search for “Telford, Shropshire” returned Telford Services on the M54 first, then a Shrewsbury suburb called Telford Estate. A settlement search returns the town of Telford (`place/town`, node 26701389). The area that should be drawn is the administrative boundary Telford and Wrekin (relation 167058), bounding box 52.61–52.83 N, 2.67–2.31 W. The map shows that district, labelled approximate. There is no pin on a building and no photograph. Shropshire uses the administrative boundary (relation 167060), the same box as the ceremonial county in this lookup.

**Combermere Abbey, a specific venue.** The library already has “Combermere Abbey Estate”, Whitchurch, SY13 4AJ, with a studio pin at 52.9771, -2.6656, a contact, and a capacity. Research starts there and does not create a second row. OSM also has one building, “Combermere Abbey” (way 435127812), Dark Lane, SY13 4AJ, described only as “Stately home.” That building has no website tag. Its pin is about 3 km from the library pin. The library pin, contact, and capacity stay as the studio recorded them. The OSM description can be stored as a sourced sentence. Commons has a usable photograph, `File:Combermere Abbey.jpg`, CC BY-SA 2.5, photographed by Espresso Addict, file page `https://commons.wikimedia.org/wiki/File:Combermere_Abbey.jpg`. Showing it requires that author, licence, and link. The 1829 engraving is public domain but is not a current photograph, so it is not the default. No OSM tag describes filming permission, so the filming line stays blank.

### How a change becomes a library row

```mermaid
flowchart TD
  save["Customer or studio saves a ceremony or reception location"] --> changed{"Text or coordinates changed?"}
  changed -->|No| cache["Show the cached library link"]
  changed -->|Yes| kind{"What did they name?"}
  kind -->|Nothing usable| empty["Empty state"]
  kind -->|An area| area["Find the boundary. Store APPROXIMATE. No pin, no photo"]
  kind -->|A venue| lib["Search this brand's Locations Library"]
  lib -->|One row| link["Link the slot. Do not overwrite locked fields"]
  lib -->|Several rows| ask["Ask the studio which row"]
  lib -->|None| osm["Nominatim candidates, venue types only"]
  osm -->|One| create["Create one library row from returned tags, then a Commons photo if the licence allows"]
  osm -->|Several| ask
  osm -->|None| words["Keep the customer's words. No invented venue"]
  create --> link
  link --> both["Inquiry and project read the same location_id"]
```

Ceremony and reception each run this on their own. “Same place” points both at one library row. Refresh repeats the search and fills only empty, unlocked fields. A field the studio has edited is locked. The customer’s sentence remains on the inquiry submission even after a library name is confirmed.

The inquiry card stops calling Nominatim on every open. Distance from the studio uses coordinates already stored.

### Column 1 and the project

Map on top, photograph under it, then the sourced description, the website when a source gave one, and filming notes only when the studio or a source wrote them. Each block is labelled approximate, verified, or needs a choice. The project overview reads the same `location_id`. It does not keep a private copy of the venue. Existing projects are not backfilled. A failed lookup leaves the current card text in place.

## Phases

**A. Fact list.** One selector turns intake answers and the discovery submission into the snapshot sentence, the priority lines, and the ceremony/reception pair. It covers a wedding, a birthday, and an inquiry with almost nothing filled in. Spec before UI.

**B. Snapshot on the inquiry.** Store the text and whether it is automatic or manual. Schema change is reviewed before it is applied. Save of the inquiry form or the questionnaire refreshes automatic text only. Edit freezes it. Update warns, then clears the freeze.

**C. Event and venue.** Keep current date and guest editing. Show reception when the wizard recorded a different place. Stack the Leaflet map above the photograph. Empty states stay empty. After this architecture is approved, add the library fields a source can fill and the change-triggered lookup. Remove the geocode that runs because the inquiry was opened.

**D. Project handover.** The project overview shows the snapshot and the customer priorities, and links back to the inquiry. Existing projects are not backfilled. Sales notes are not copied.

**E. Connected screens.** Proposals, estimates, and the package column keep their own jobs. They do not gain a second profile.

**F. Proof.** Selector spec, then a browser walk on a synthetic inquiry: thin snapshot, discovery save rewrites it, manual edit survives a later save, Update restores automatic text, unknown venue stays blank, Availability and Package still work. A converted synthetic project shows the same customer text. Inquiry 298, project 133, and contract 166 stay untouched.

## Likely files

`InquiryTab.tsx` and `event-details-card/` for Column 1. A new snapshot selector beside the discovery record helper. Inquiry update and discovery save call the snapshot refresh. `inquiry-lifecycle.service.ts` only if the project needs a copied snapshot; prefer reading the inquiry by `inquiry_id`. Location research writes the existing `locations_library` row and the slot’s `location_id`. New columns are the website, sourced description, photograph, licence, author, source page, OSM id, and a lock for each field the studio edited. No new questionnaire and no second venue table.

## Not in this plan

Skip-discovery. Rebuilding draft and complete. Moving Availability or Package. Agent 2 film cloning. A migration that rewrites booked projects.
