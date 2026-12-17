import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import {
  DEVELOPER_ROLE_METADATA,
  PLATFORM_METADATA,
  type CandidateReportSchema,
} from "@devrank/contracts";

type Report = Pick<
  ReturnType<typeof CandidateReportSchema.parse>,
  "latestScore" | "evidence" | "feedbackReport"
>;
const green = rgb(0.06, 0.33, 0.23);
const ink = rgb(0.1, 0.15, 0.18);
const muted = rgb(0.32, 0.38, 0.42);

function printable(characters: string[], font: PDFFont) {
  return characters
    .map((character) => {
      try {
        font.encodeText(character);
        return character;
      } catch {
        return `[U+${character.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}]`;
      }
    })
    .join("");
}

export async function createAssessmentPdf(report: Report, name: string | null) {
  const score = report.latestScore;
  if (!score)
    throw Object.assign(new Error("Score snapshot not found"), { status: 404 });

  const document = await PDFDocument.create();
  document.setTitle("DevRank Developer Assessment");
  document.setAuthor("DevRank");
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  let page: PDFPage;
  let y = 0;
  let usedCodePoints = false;
  function addPage() {
    page = document.addPage([595, 842]);
    page.drawText("DevRank  /  Developer Assessment", {
      x: 48,
      y: 797,
      font: bold,
      size: 12,
      color: green,
    });
    page.drawLine({
      start: { x: 48, y: 783 },
      end: { x: 547, y: 783 },
      thickness: 1,
      color: green,
    });
    page.drawText(`DevRank  |  Candidate copy  |  ${document.getPageCount()}`, {
      x: 48,
      y: 34,
      font: regular,
      size: 9,
      color: muted,
    });
    y = 753;
  }
  function write(
    text: string,
    { font = regular, size = 11, color = ink } = {},
  ) {
    const characters = Array.from(text.normalize("NFC").replace(/\s+/g, " "));
    const excerpt = characters.slice(0, 3000);
    let lines = printable(excerpt, font);
    if (lines !== excerpt.join("")) usedCodePoints = true;
    if (characters.length > excerpt.length) lines += " [text shortened]";
    let line = "";
    function draw(value: string) {
      if (y < 60) addPage();
      page.drawText(value, { x: 48, y, font, size, color });
      y -= size + 5;
    }
    for (const word of lines.split(" ")) {
      const combined = line ? line + " " + word : word;
      if (font.widthOfTextAtSize(combined, size) <= 499) {
        line = combined;
        continue;
      }
      if (line) draw(line);
      line = "";
      for (const character of word) {
        if (font.widthOfTextAtSize(line + character, size) > 499) {
          draw(line);
          line = "";
        }
        line += character;
      }
    }
    if (line) draw(line);
    y -= 3;
  }
  function heading(text: string) {
    if (y < 115) addPage();
    y -= 10;
    write(text, { font: bold, size: 13, color: green });
  }

  addPage();
  write(name?.trim() || "DevRank candidate", { font: bold, size: 24 });
  write(DEVELOPER_ROLE_METADATA[score.role].label, { size: 14 });
  write(`Evaluation date: ${score.scoredAt.slice(0, 10)} (UTC)`);
  write(
    `Methodology: scoring v${score.scoringVersion ?? " unknown"} / rule v${score.scoringRuleVersion ?? " unknown"}`,
  );
  heading("Assessment overview");
  write(
    `Developer Score: ${score.overallScore === null ? "Withheld (insufficient evidence)" : score.overallScore + " / 100"}`,
  );
  write(
    `Experimental interview readiness: ${score.readiness ?? "Unavailable"}`,
  );
  write(
    `Data Trust (fetched or deployment-check share): ${score.dataTrustScore === null ? "Unavailable" : Math.round(score.dataTrustScore * 100) + "%"}`,
  );

  write(
    `Evidence freshness: ${report.evidence.evidenceTrust?.freshness ?? "unknown"}`,
  );
  if (score.scoringVersion === 3)
    write(
      "Supported score from verified accounts. Manual totals and URL checks are excluded. Missing optional observations earn no points. Required gaps or unavailable weighted evidence prevent a total.",
    );
  heading("Component scores");
  for (const component of score.componentBreakdown)
    write(
      `${component.label}: ${component.rawScore === null ? component.status : (component.isLowerBound ? "at least " : "") + component.rawScore + " / 100"} (weight ${(component.effectiveWeight * 100).toFixed(2)}%${component.rawScore === null ? "" : ", " + component.weightedScore + " points"})`,
    );

  heading("Evidence sources and limitations");
  const evidence = report.evidence;
  const observations = [
    ...evidence.platformSnapshots,
    ...evidence.codingObservations,
  ];
  const platformNames = (platforms: (keyof typeof PLATFORM_METADATA)[]) =>
    [...new Set(platforms)]
      .map((platform) => PLATFORM_METADATA[platform].displayName)
      .join(", ") || "None recorded";
  write(
    `Verified account ownership: ${platformNames(evidence.verifiedOwnershipPlatforms)}`,
  );
  write(
    `Platform-fetched observations: ${platformNames(observations.filter(({ origin }) => origin === "fetched").map(({ platform }) => platform))}`,
  );
  write(
    `Self-reported observations: ${platformNames(observations.filter(({ origin }) => origin === "self_reported").map(({ platform }) => platform))}. Self-reported values are candidate supplied.`,
  );
  write(
    `Missing required components: ${evidence.missingRequiredComponents.map((key) => score.componentBreakdown.find((item) => item.key === key)?.label ?? key).join(", ") || "None recorded"}`,
  );
  const staleEvidence = [
    ...evidence.platformSnapshots,
    ...evidence.repositoryEvidences,
    ...evidence.deploymentVerifications,
  ].filter(({ evidenceTrust }) => evidenceTrust?.freshness === "stale").length;
  if (staleEvidence)
    write(
      `Outdated evidence records: ${staleEvidence}. The assessment reflects observations available at the evaluation date.`,
    );
  write(
    "Ownership verification confirms an account link. Component values may use partial or unavailable evidence.",
  );

  const feedback = report.feedbackReport;
  const components = score.componentBreakdown.filter(
    ({ rawScore }) => rawScore !== null,
  );
  heading("Strengths");
  const strongest = [...components].sort(
    (a, b) => b.weightedScore - a.weightedScore,
  )[0];
  write(
    strongest && score.overallScore !== null
      ? `Highest weighted contribution: ${strongest.label}.`
      : "No scored strength recorded.",
  );
  heading("Improvement areas");
  const weakest = [...components].sort((a, b) => a.rawScore! - b.rawScore!)[0];
  if (evidence.missingRequiredComponents.length)
    write("Supply evidence for the missing required components listed above.");
  else
    write(
      weakest
        ? `Lowest observed component score: ${weakest.label}.`
        : "Collect assessment evidence to identify improvement areas.",
    );

  heading(
    feedback?.source === "openai"
      ? "AI advisory feedback"
      : "Advisory feedback",
  );
  if (feedback) {
    write(
      `Source: ${feedback.source === "openai" ? "AI-generated" : feedback.source === "deterministic" ? "Rule-based" : "Unspecified"}. Advisory feedback is separate from the scored assessment.`,
    );
    write(feedback.summary);
    for (const strength of feedback.strengths.slice(0, 5))
      write(`Strength: ${strength}`);
    for (const gap of feedback.gaps.slice(0, 5))
      write(`Improvement area: ${gap}`);
    for (const action of feedback.actionPlan.slice(0, 5))
      write(`${action.title}: ${action.description}`);
    if (
      [feedback.strengths, feedback.gaps, feedback.actionPlan].some(
        (items) => items.length > 5,
      )
    )
      write("See the dashboard for the full advisory feedback.");
  } else {
    write("No advisory feedback is available for this assessment.");
  }
  if (usedCodePoints)
    write(
      "Bracketed U+ codes identify characters unavailable in the PDF font.",
      {
        size: 10,
        color: muted,
      },
    );

  return document.save();
}
