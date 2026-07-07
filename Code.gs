/**
 * Cards Connecting Humanity — rating collector backend.
 *
 * DEPLOYMENT INSTRUCTIONS
 * =======================
 * 1. Create (or open) the Google Sheet you want responses written to.
 * 2. In that Sheet: Extensions -> Apps Script. This opens the script editor
 *    already bound to the Sheet (that binding is required — this script
 *    uses SpreadsheetApp.getActiveSpreadsheet(), which resolves to whatever
 *    Sheet it's bound to).
 * 3. Delete any boilerplate code in the editor and paste this whole file in
 *    as Code.gs.
 * 4. Click Deploy -> New deployment.
 *      - Select type: "Web app".
 *      - Execute as: "Me" (your account) — this lets the script write to
 *        the Sheet on behalf of anyone submitting, without them needing
 *        their own Google account.
 *      - Who has access: "Anyone" — required so the static frontend (no
 *        login) can POST to it. There is no other auth in front of this
 *        endpoint, so treat the resulting URL as a credential: don't post
 *        it publicly beyond embedding it in your own frontend's fetch call.
 * 5. Click Deploy, authorize the requested permissions, then copy the Web
 *    App URL it gives you (looks like
 *    https://script.google.com/macros/s/AKfycb.../exec).
 * 6. Paste that URL into APPS_SCRIPT_URL in app.js.
 * 7. If you edit this script later, you must create a "New deployment" (or
 *    a new version under Manage deployments) for changes to take effect —
 *    saving the script alone does not update the live /exec URL.
 *
 * The first time it runs it will create a header row automatically if the
 * sheet is empty.
 */

var SHEET_NAME = "Ratings"; // change if you want responses on a specific tab
var HEADERS = [
  "Timestamp",
  "Player Name",
  "Session",
  "Prompt ID",
  "Prompt Text",
  "Category",
  "Quality",
  "Depth",
  "Feedback",
];

function getOrCreateSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
  }
  return sheet;
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ ok: false, error: "Missing request body" });
    }

    var data = JSON.parse(e.postData.contents);

    var sheet = getOrCreateSheet_();
    sheet.appendRow([
      data.timestamp || new Date().toISOString(),
      data.player_name || "",
      data.session_label || "",
      data.prompt_id || "",
      data.prompt_text || "",
      data.category || "",
      data.quality || "",
      data.depth || "",
      data.feedback || "",
    ]);

    return jsonResponse_({ ok: true });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
