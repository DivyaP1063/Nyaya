import path from "node:path";
import { existsSync } from "node:fs";
import { extractForms } from "../forms/extract.js";
import { log } from "../logger.js";

const pdf = existsSync(process.env.BNS_PDF_PATH || "")
  ? process.env.BNS_PDF_PATH!
  : existsSync("../data/raw/bns.pdf")
    ? "../data/raw/bns.pdf"
    : "../BNS bare act 2023.pdf";
const out = process.env.FORMS_OUT_DIR || "../data/forms";

extractForms(path.resolve(pdf), path.resolve(out))
  .then((rows) => {
    log.info({ extracted: rows.length });
    process.exit(0);
  })
  .catch((e) => {
    log.error(e);
    process.exit(1);
  });
