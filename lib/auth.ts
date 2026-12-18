import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { hashPassword, verifyPassword } from "./password";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { db } from "@/src/db";
import {
    account,
    accountRelations,
    session,
    sessionRelations,
    user,
    userRelations,
    verification,
} from "@/auth-schema";

export const auth = betterAuth({
    database: drizzleAdapter(db, {
        provider: "pg",
        schema: {
            user,
            account,
            session,
            verification,
            userRelations,
            sessionRelations,
            accountRelations,
        },
    }),
    plugins: [nextCookies()],
    // HTTP 회원가입 경로만 차단 (내부 API인 uth.api.signUpEmail은 유지)
    disabledPaths: ["/sign-up/email"],
    emailAndPassword: {
        enabled: true,
        password: {
            hash: hashPassword,
            verify: verifyPassword,
        },
    },
    session: {
        expiresIn: 300,
        updateAge: 0,
    },
});
