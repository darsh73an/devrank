import { clerkMiddleware } from "@clerk/nextjs/server";
import {
  NextResponse,
  type NextFetchEvent,
  type NextRequest,
} from "next/server";
import { clerkConfigured, clerkRoutes } from "./lib/auth-config";

function isProtected(request: NextRequest) {
  const [, segment, child] = request.nextUrl.pathname.split("/");
  if (segment === "settings") return child !== "export";
  return [
    "workspace",
    "notifications",
    "become-a-recruiter",
    "onboarding",
    "candidate",
    "recruiter",
  ].includes(segment);
}

const authenticate = clerkMiddleware(
  async (auth, request) => {
    if (request.nextUrl.pathname === "/become-a-recruiter") {
      const session = await auth();
      if (!session.userId)
        return session.redirectToSignIn({
          returnBackUrl: new URL("/become-a-recruiter", request.url).href,
        });
    } else if (isProtected(request)) await auth.protect();
  },
  {
    ...clerkRoutes,
    authorizedParties: process.env.CLERK_AUTHORIZED_PARTIES?.split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  },
);

export default function middleware(
  request: NextRequest,
  event: NextFetchEvent,
) {
  if (request.nextUrl.pathname === "/methodology") return NextResponse.next();
  if (clerkConfigured) return authenticate(request, event);
  if (isProtected(request)) {
    const signIn = new URL(clerkRoutes.signInUrl, request.url);
    if (request.nextUrl.pathname === "/become-a-recruiter")
      signIn.searchParams.set("redirect_url", request.nextUrl.pathname);
    return NextResponse.redirect(signIn);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
