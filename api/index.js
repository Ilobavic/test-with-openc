// Vercel serverless entry point.
//
// This re-exports the Express app as a Node function. Vercel keeps the
// original request path when rewriting to this function, so all /api routes
// work unchanged. Socket.IO is not available on serverless; the frontend
// degrades to polling fallbacks.
import { createApp } from '../server/app.js'

const app = createApp()

export default app
