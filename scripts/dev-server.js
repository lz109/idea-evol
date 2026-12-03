import { startServer } from "./server.js";
// Test controls are opt-in through this local development entry point only.
if (process.env.NODE_ENV !== "production") process.env.LOCAL_TEST_CONTROLS = "1";
startServer();
