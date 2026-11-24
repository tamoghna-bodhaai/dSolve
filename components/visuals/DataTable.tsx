"use client";

import type { TableSpec } from "@/lib/schemas";
import { MathInline } from "../MathMarkdown";
import { Figure } from "./Figure";

type Spec = TableSpec;

/** ICE tables, titration data, comparisons. Cells may carry inline LaTeX. */
export function DataTable({ spec }: { spec: Spec }) {
  const cols = spec.headers.length;

  return (
    <Figure caption={spec.caption} scroll>
      <table className="w-full border-collapse text-left font-sans text-sm">
        <thead>
          <tr>
            {spec.headers.map((h, i) => (
              <th
                key={`${h}-${i}`}
                scope="col"
                className="border-b border-rule px-3 py-2 align-bottom font-mono text-[0.6875rem] font-medium uppercase tracking-wider text-ink-2"
              >
                <MathInline>{h}</MathInline>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {spec.rows.map((row, r) => (
            <tr key={r} className="border-b border-rule last:border-0">
              {/* Pad or trim so a short row can't shear the table. */}
              {Array.from({ length: cols }, (_, cI) => (
                <td key={cI} className="px-3 py-2 align-top whitespace-nowrap">
                  <MathInline>{row[cI] ?? ""}</MathInline>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Figure>
  );
}
