import { createInterface } from "node:readline";

export function askYes(question, onYes) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  rl.question(`${question} (y/n) `, (answer) => {
    rl.close();
    if (answer.trim().toLowerCase() === "y") onYes();
  });
}
