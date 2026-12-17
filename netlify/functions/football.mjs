const API_BASE = "https://v3.football.api-sports.io";

const HEADERS = {
  "x-apisports-key": process.env.FOOTBALL_API_KEY
};

const TIMEZONE = "Africa/Lagos";
const SEASON = 2026;

const FINISHED_STATUSES = ["FT", "AET", "PEN", "AWD", "WO"];
const UPCOMING_STATUSES = ["NS", "TBD", "PST"];

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=30"
    },
    body: JSON.stringify(body)
  };
}

function getDate(offset = 0) {
  const date = new Date();

  date.setUTCDate(date.getUTCDate() + offset);

  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

async function apiRequest(endpoint, params = {}) {
  const url = new URL(API_BASE + endpoint);

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, value);
    }
  });

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: HEADERS
  });

  const data = await response.json();

  if (!response.ok || (data.errors && Object.keys(data.errors).length)) {
    throw new Error(
      JSON.stringify(data.errors || data.message || "Football API request failed.")
    );
  }

  return data;
}

async function getFixturesForWindow() {
  const dates = [
    getDate(-1),
    getDate(0),
    getDate(1)
  ];

  const results = await Promise.all(
    dates.map(date =>
      apiRequest("/fixtures", {
        date,
        timezone: TIMEZONE
      })
    )
  );

  const all = results.flatMap(result => result.response || []);

  const unique = new Map();

  all.forEach(match => {
    unique.set(match.fixture.id, match);
  });

  return [...unique.values()];
}

function isToday(match) {
  const matchDate = new Date(match.fixture.date);

  const localDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(matchDate);

  return localDate === getDate(0);
}

async function getMatchList(type) {
  if (type === "live") {
    const data = await apiRequest("/fixtures", {
      live: "all",
      timezone: TIMEZONE
    });

    return data.response || [];
  }

  const matches = await getFixturesForWindow();

  if (type === "today") {
    return matches.filter(isToday);
  }

  if (type === "upcoming") {
    return matches.filter(match =>
      UPCOMING_STATUSES.includes(match.fixture.status.short)
    );
  }

  if (type === "finished") {
    return matches.filter(match =>
      FINISHED_STATUSES.includes(match.fixture.status.short)
    );
  }

  return matches;
}

async function getMatchDetails(id, section) {
  const allowedSections = {
    events: "/fixtures/events",
    statistics: "/fixtures/statistics",
    lineups: "/fixtures/lineups"
  };

  const endpoint = allowedSections[section];

  if (!endpoint) {
    throw new Error("Invalid match details section.");
  }

  return apiRequest(endpoint, {
    fixture: id
  });
}

async function getStandings(league, season) {
  return apiRequest("/standings", {
    league,
    season
  });
}

async function getTopScorers(league, season) {
  return apiRequest("/players/topscorers", {
    league,
    season
  });
}

async function getTeam(id) {
  return apiRequest("/teams", {
    id
  });
}

export const handler = async event => {
  try {
    if (!process.env.FOOTBALL_API_KEY) {
      return json(500, {
        error: "Football API key is missing. Check your Netlify environment variables."
      });
    }

    const params = event.queryStringParameters || {};

    const type = params.type || "live";

    let result;

    switch (type) {

      case "live":
      case "today":
      case "upcoming":
      case "finished":
        result = await getMatchList(type);
        break;

      case "details": {
        const id = Number(params.id);
        const section = params.section || "events";

        if (!Number.isInteger(id) || id <= 0) {
          return json(400, {
            error: "A valid match ID is required."
          });
        }

        result = await getMatchDetails(id, section);
        break;
      }

      case "standings": {
        const league = Number(params.league);
        const season = Number(params.season || SEASON);

        if (!Number.isInteger(league) || league <= 0) {
          return json(400, {
            error: "A valid league ID is required."
          });
        }

        result = await getStandings(league, season);
        break;
      }

      case "topscorers": {
        const league = Number(params.league);
        const season = Number(params.season || SEASON);

        if (!Number.isInteger(league) || league <= 0) {
          return json(400, {
            error: "A valid league ID is required."
          });
        }

        result = await getTopScorers(league, season);
        break;
      }

      case "team": {
        const id = Number(params.id);

        if (!Number.isInteger(id) || id <= 0) {
          return json(400, {
            error: "A valid team ID is required."
          });
        }

        result = await getTeam(id);
        break;
      }

      default:
        return json(400, {
          error: "Invalid request type."
        });
    }

    return json(200, result);

  } catch (error) {
    console.error("Football function error:", error);

    return json(500, {
      error: "Football API request failed.",
      details: error.message
    });
  }
};
