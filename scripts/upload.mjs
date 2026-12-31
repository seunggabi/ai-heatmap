import { collectDaily } from "./ccusage-daily.mjs";
import * as github from "./github.mjs";
import { buildActivities, keepHighest, mergeMachines, sharedDays } from "./heatmap-data.mjs";
import { machineFile, pickMachineName } from "./machine-name.mjs";

const MERGED = "data.json";
const isMachineFile = (name) => /^data-.+\.json$/.test(name);
const toText = (days) => JSON.stringify(days, null, 2);

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// Two computers can finish a session at the same moment. GitHub rejects the
// second write, so read everything again and redo the merge.
function retryOnConflict(step, wait) {
  for (let attempt = 1; ; attempt++) {
    try {
      return step();
    } catch (err) {
      if (!(err instanceof github.ConflictError) || attempt === 5) throw err;
      wait(attempt * 500 + Math.random() * 1000);
    }
  }
}

/**
 * Upload this computer's usage, then rebuild data.json from every computer's file.
 * Any read that fails stops the upload: skipping a file would drop its days.
 */
export function upload({
  repo, name, since, until,
  log = () => {}, gh = github, collect = collectDaily, pickName = pickMachineName, wait = sleepSync,
}) {
  const fresh = buildActivities(collect({ since, until, log }));

  const readDays = (file, sha) => {
    const days = JSON.parse(gh.readBlob(repo, sha));
    if (!Array.isArray(days)) throw new Error(`public/${file} in ${repo} is not a list of days`);
    return days;
  };

  // One commit for both files: hosts such as Vercel deploy every commit and limit deploys per day.
  return retryOnConflict(() => {
    const head = gh.readHead(repo);
    const files = gh.listPublic(repo, head.oid);
    const machine = pickName({ explicit: name, files: [...files.keys()] });
    const own = machineFile(machine);
    const others = [...files]
      .filter(([file]) => isMachineFile(file) && file !== own)
      .map(([file, sha]) => [file, readDays(file, sha)]);

    if (!files.has(own)) {
      const same = others.find(([, days]) => sharedDays(days, fresh) > 0)?.[0];
      if (same) {
        throw new Error(
          `public/${same} already holds this computer's usage, so a new ${own} would count it twice. ` +
            `Run again with --name ${same.slice("data-".length, -".json".length)}`,
        );
      }
    }

    const previous = files.has(own) ? readDays(own, files.get(own)) : [];
    const mine = keepHighest(previous, fresh);
    const merged = mergeMachines([mine, ...others.map(([, days]) => days)]);
    const changes = {};
    if (toText(previous) !== toText(mine)) changes[own] = toText(mine);
    if (!files.has(MERGED) || toText(readDays(MERGED, files.get(MERGED))) !== toText(merged)) changes[MERGED] = toText(merged);

    if (Object.keys(changes).length) {
      gh.commitPublic(repo, head, changes);
      log(`Pushed ${Object.keys(changes).join(" and ")} to ${repo} (${others.length + 1} computer(s))`);
    } else {
      log(`${repo} is already up to date`);
    }
    return { machine };
  }, wait);
}
