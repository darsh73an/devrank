import { clerkMiddleware } from "@clerk/nextjs/server";
import {
  NextResponse,
  type NextFetchEvent,
  type NextRequest,
} from "next/server";
import { clerkConfigured, clerkRoutes } from "./lib/auth-config";

function isProtected(request: NextRequest) {
  const [, segment] = request.nextUrl.pathname.split("/");
  return ["workspace", "onboarding", "candidate", "recruiter"].includes(
    segment,
  );
}

const authenticate = clerkMiddleware(async (auth, request) => {
  if (isProtected(request)) await auth.protect();
}, clerkRoutes);

export default function middleware(
  request: NextRequest,
  event: NextFetchEvent,
) {
  if (request.nextUrl.pathname === "/methodology") return NextResponse.next();
  if (clerkConfigured) return authenticate(request, event);
  if (isProtected(request)) {
    return NextResponse.redirect(new URL(clerkRoutes.signInUrl, request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
