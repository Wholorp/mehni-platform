import { NextResponse } from "next/server"

// Feature disabled — UI locked; API returns 410 Gone so deprecated clients fail cleanly.
export function POST() {
  return NextResponse.json(
    { error: "LinkedIn analysis is not available yet", code: "FEATURE_DISABLED" },
    { status: 410 }
  )
}

export function GET() {
  return NextResponse.json(
    { error: "LinkedIn analysis is not available yet", code: "FEATURE_DISABLED" },
    { status: 410 }
  )
}
