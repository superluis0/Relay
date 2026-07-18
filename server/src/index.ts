import "./llm/env";
import { createApp } from "./routes";

const app = createApp();
const port = 4601;

app.listen(port, () => {
  console.log(`NIGHTINGALE runtime listening on port ${port}`);
});
