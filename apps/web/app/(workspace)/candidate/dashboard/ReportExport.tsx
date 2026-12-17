"use client";
import { notify } from "../../../../components/ui/Toast";

import { useState } from "react";
import {
  CANDIDATE_REPORT_EXPORT_SCHEMA_VERSION,
  type CandidateReportExportSchema,
} from "@devrank/contracts";
import { Button } from "../../../../components/ui";
import { muted } from "./score-format";

type ReportExportDocument = ReturnType<
  typeof CandidateReportExportSchema.parse
>;

export function ReportExport({
  report,
}: {
  report: ReportExportDocument["report"];
}) {
  const [message, setMessage] = useState("");
  const [manualCopy, setManualCopy] = useState("");

  function serialize() {
    const document: ReportExportDocument = {
      schemaVersion: CANDIDATE_REPORT_EXPORT_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      report,
    };
    return JSON.stringify(document, null, 2) + "\n";
  }

  function download() {
    const url = URL.createObjectURL(
      new Blob([serialize()], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "devrank-report.json";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    setMessage("JSON download started.");
    notify("info", "JSON download started.");
  }

  async function copy() {
    const json = serialize();
    try {
      await navigator.clipboard.writeText(json);
      setManualCopy("");
      setMessage("Report copied as JSON.");
      notify("success", "Report copied as JSON.");
    } catch {
      setManualCopy(json);
      setMessage("Select the report text below to copy it.");
      notify("warning", "Select the report text below to copy it.");
    }
  }

  return (
    <div
      role="group"
      aria-label="Report export"
      className="space-y-2 rounded-lg border border-line bg-surface px-3 py-2"
    >
      <p className={muted}>
        Private exploratory report · Includes personal evidence and experimental
        readiness.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" type="button" variant="secondary" onClick={download}>
          Download JSON
        </Button>
        <Button size="sm" type="button" variant="ghost" onClick={copy}>
          Copy JSON
        </Button>
        <p role="status" className={`text-xs ${muted}`}>
          {message}
        </p>
      </div>
      {manualCopy && (
        <textarea
          aria-label="Report JSON"
          className="form-control font-mono text-xs"
          onFocus={(event) => event.currentTarget.select()}
          readOnly
          rows={6}
          value={manualCopy}
        />
      )}
    </div>
  );
}
