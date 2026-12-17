/* eslint-disable */
  /**
   * Generated `api` utility.
   *
   * THIS CODE IS AUTOMATICALLY GENERATED.
   *
   * To regenerate, run `npx convex dev`.
   * @module
   */
  
  import type { ApiFromModules, FilterApi, FunctionReference } from "convex/server";
  import type * as alerts from "../alerts.js";
import type * as alertsSend from "../alertsSend.js";
import type * as calendar from "../calendar.js";
import type * as crons from "../crons.js";
import type * as hackathons from "../hackathons.js";
import type * as http from "../http.js";
import type * as integrations_firecrawl from "../integrations/firecrawl.js";
import type * as integrations_resend from "../integrations/resend.js";
import type * as integrations_sentry from "../integrations/sentry.js";
import type * as integrations_supermemory from "../integrations/supermemory.js";
import type * as lib_countries from "../lib/countries.js";
import type * as lib_eligibility from "../lib/eligibility.js";
import type * as lib_fit from "../lib/fit.js";
import type * as lib_ics from "../lib/ics.js";
import type * as lib_normalize from "../lib/normalize.js";
import type * as lib_prefs from "../lib/prefs.js";
import type * as lib_rank from "../lib/rank.js";
import type * as lib_scan from "../lib/scan.js";
import type * as lib_scoring from "../lib/scoring.js";
import type * as lib_taste from "../lib/taste.js";
import type * as lib_validators from "../lib/validators.js";
import type * as lib_visitor from "../lib/visitor.js";
import type * as memory from "../memory.js";
import type * as preferences from "../preferences.js";
import type * as scrape from "../scrape.js";
import type * as scrapeState from "../scrapeState.js";
import type * as sources_detail from "../sources/detail.js";
import type * as sources_devpost from "../sources/devpost.js";
import type * as sources_generic from "../sources/generic.js";
import type * as sources_index from "../sources/index.js";
import type * as sources_mlh from "../sources/mlh.js";
import type * as sources_types from "../sources/types.js";
import type * as taste from "../taste.js";

  /**
   * A utility for referencing Convex functions in your app's API.
   *
   * Usage:
   * ```js
   * const myFunctionReference = api.myModule.myFunction;
   * ```
   */
  declare const fullApi: ApiFromModules<{
    "alerts": typeof alerts,
"alertsSend": typeof alertsSend,
"calendar": typeof calendar,
"crons": typeof crons,
"hackathons": typeof hackathons,
"http": typeof http,
"integrations/firecrawl": typeof integrations_firecrawl,
"integrations/resend": typeof integrations_resend,
"integrations/sentry": typeof integrations_sentry,
"integrations/supermemory": typeof integrations_supermemory,
"lib/countries": typeof lib_countries,
"lib/eligibility": typeof lib_eligibility,
"lib/fit": typeof lib_fit,
"lib/ics": typeof lib_ics,
"lib/normalize": typeof lib_normalize,
"lib/prefs": typeof lib_prefs,
"lib/rank": typeof lib_rank,
"lib/scan": typeof lib_scan,
"lib/scoring": typeof lib_scoring,
"lib/taste": typeof lib_taste,
"lib/validators": typeof lib_validators,
"lib/visitor": typeof lib_visitor,
"memory": typeof memory,
"preferences": typeof preferences,
"scrape": typeof scrape,
"scrapeState": typeof scrapeState,
"sources/detail": typeof sources_detail,
"sources/devpost": typeof sources_devpost,
"sources/generic": typeof sources_generic,
"sources/index": typeof sources_index,
"sources/mlh": typeof sources_mlh,
"sources/types": typeof sources_types,
"taste": typeof taste,
  }>;
  export declare const api: FilterApi<typeof fullApi, FunctionReference<any, "public">>;
  export declare const internal: FilterApi<typeof fullApi, FunctionReference<any, "internal">>;
  