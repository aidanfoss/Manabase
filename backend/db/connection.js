// backend/db/connection.js
import knex from "knex";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Use /data when running in production (e.g. inside container)
const isProd = process.env.NODE_ENV === "production";
const isTest = process.env.NODE_ENV === "test";

// Determine correct DB path
let dbPath;
if (isTest) {
  dbPath = ":memory:";
} else if (isProd) {
  dbPath = "/data/manabase.db";
} else {
  dbPath = path.join(__dirname, "manabase.db");
}

// Ensure folder exists (avoids "no such file or directory" on first run)
try {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
} catch (err) {
  console.warn("️ Could not ensure DB directory:", err.message);
}

// console.log(` Using database at: ${dbPath}`);

export const db = knex({
  client: "sqlite3",
  connection: {
    filename: dbPath,
  },
  useNullAsDefault: true,
});

// Auto-create tables if missing
export async function initDB() {
  const hasUsers = await db.schema.hasTable("users");
  if (!hasUsers) {
    await db.schema.createTable("users", (t) => {
      t.uuid("id").primary().defaultTo(db.raw("(lower(hex(randomblob(16))))"));
      t.string("email").unique().notNullable();
      t.string("username").notNullable();
      t.string("password_hash").nullable(); // Changed to nullable from main
      t.string("archidekt_username");
      t.integer("archidekt_id");
      t.json("archidekt_tag_mappings");
      t.string("moxfield_username");
      t.string("moxfield_id");
      t.json("moxfield_tag_mappings");
      t.string("google_id").nullable().unique();
      t.string("discord_id").nullable().unique();
      t.string("avatar_url").nullable();
      t.string("default_card_back").defaultTo("b:black lotus");
      t.timestamps(true, true);
    });
  } else {
    // Migration for existing users table
    const hasArchidektUsername = await db.schema.hasColumn("users", "archidekt_username");
    if (!hasArchidektUsername) {
      await db.schema.table("users", (t) => {
        t.string("archidekt_username");
        t.integer("archidekt_id");
        t.json("archidekt_tag_mappings");
      });
// console.log(" Added archidekt columns to users table");
    }

    const hasMoxfieldUsername = await db.schema.hasColumn("users", "moxfield_username");
    if (!hasMoxfieldUsername) {
      await db.schema.table("users", (t) => {
        t.string("moxfield_username");
        t.string("moxfield_id");
        t.json("moxfield_tag_mappings");
      });
    }

    const hasGoogleId = await db.schema.hasColumn("users", "google_id");
    if (!hasGoogleId) {
      await db.schema.table("users", (t) => {
        t.string("google_id").nullable().unique();
      });
// console.log(" Added google_id column to users table");
    }

    const hasDiscordId = await db.schema.hasColumn("users", "discord_id");
    if (!hasDiscordId) {
      await db.schema.table("users", (t) => {
        t.string("discord_id").nullable().unique();
      });
// console.log(" Added discord_id column to users table");
    }

    const hasAvatarUrl = await db.schema.hasColumn("users", "avatar_url");
    if (!hasAvatarUrl) {
      await db.schema.table("users", (t) => {
        t.string("avatar_url").nullable();
      });
// console.log(" Added avatar_url column to users table");
    }

    const hasDefaultCardBack = await db.schema.hasColumn("users", "default_card_back");
    if (!hasDefaultCardBack) {
      await db.schema.table("users", (t) => {
        t.string("default_card_back").defaultTo("b:black lotus");
      });
// console.log(" Added default_card_back column to users table (defaulting to Black Lotus)");
    }
  }

  // Friend codes, for new and existing databases alike
  // (migrations/20231127_add_friend_code_to_users.js is never run). SQLite cannot
  // add a UNIQUE column with ALTER TABLE, so uniqueness comes from an index.
  const hasFriendCode = await db.schema.hasColumn("users", "friend_code");
  if (!hasFriendCode) {
    await db.schema.table("users", (t) => {
      t.string("friend_code", 8).nullable();
    });
  }
  await db.raw("CREATE UNIQUE INDEX IF NOT EXISTS users_friend_code_unique ON users (friend_code)");

  // Create user_archidekt_decks table
  const hasUserDecks = await db.schema.hasTable("user_archidekt_decks");
  if (!hasUserDecks) {
    await db.schema.createTable("user_archidekt_decks", (t) => {
      t.uuid("id").primary().defaultTo(db.raw("(lower(hex(randomblob(16))))"));
      t.uuid("user_id").notNullable().references("id").inTable("users").onDelete("CASCADE");
      t.string("deck_id").notNullable();
      t.string("deck_name").notNullable();
      t.json("cards").nullable();
      t.string("commander").nullable();
      t.boolean("is_public").defaultTo(false);
      t.string("status").defaultTo("active"); // active, disabled, archived
      t.string("source").defaultTo("archidekt"); // archidekt, moxfield
      t.boolean("exclude_side_and_maybeboards").defaultTo(true);
      t.boolean("exclude_sideboard").defaultTo(true);
      t.boolean("exclude_maybeboard").defaultTo(true);
      t.json("boards").nullable(); // { main, sideboard, maybeboard }, each [{ name, quantity, list }]
      t.timestamps(true, true);
      t.unique(["user_id", "deck_id"]); // One entry per deck per user
    });
// console.log(" Created user_archidekt_decks table");
  } else {
    // Migration: add new columns if they don't exist
    const hasIsPublic = await db.schema.hasColumn("user_archidekt_decks", "is_public");
    if (!hasIsPublic) {
      await db.schema.alterTable("user_archidekt_decks", (t) => {
        t.boolean("is_public").defaultTo(false);
        t.string("status").defaultTo("active");
      });
// console.log(" Added is_public and status to user_archidekt_decks");
    }

    const hasCommander = await db.schema.hasColumn("user_archidekt_decks", "commander");
    if (!hasCommander) {
      await db.schema.alterTable("user_archidekt_decks", (t) => {
        t.string("commander").nullable();
      });
    }

    const hasCards = await db.schema.hasColumn("user_archidekt_decks", "cards");
    if (!hasCards) {
      await db.schema.alterTable("user_archidekt_decks", (t) => {
        t.json("cards").nullable();
      });
    }

    const hasSource = await db.schema.hasColumn("user_archidekt_decks", "source");
    if (!hasSource) {
      await db.schema.alterTable("user_archidekt_decks", (t) => {
        t.string("source").defaultTo("archidekt");
      });
    }

    const hasExcludeSideboards = await db.schema.hasColumn("user_archidekt_decks", "exclude_side_and_maybeboards");
    if (!hasExcludeSideboards) {
      await db.schema.alterTable("user_archidekt_decks", (t) => {
        t.boolean("exclude_side_and_maybeboards").defaultTo(true);
      });
    }

    const hasExcludeSideboard = await db.schema.hasColumn("user_archidekt_decks", "exclude_sideboard");
    if (!hasExcludeSideboard) {
      await db.schema.alterTable("user_archidekt_decks", (t) => {
        t.boolean("exclude_sideboard").defaultTo(true);
      });
    }

    const hasExcludeMaybeboard = await db.schema.hasColumn("user_archidekt_decks", "exclude_maybeboard");
    if (!hasExcludeMaybeboard) {
      await db.schema.alterTable("user_archidekt_decks", (t) => {
        t.boolean("exclude_maybeboard").defaultTo(true);
      });
    }

    const hasBoards = await db.schema.hasColumn("user_archidekt_decks", "boards");
    if (!hasBoards) {
      await db.schema.alterTable("user_archidekt_decks", (t) => {
        t.json("boards").nullable();
      });
    }
  }

  // Create user_archidekt_deck_items table for tracking differential syncs
  const hasDeckItems = await db.schema.hasTable("user_archidekt_deck_items");
  if (!hasDeckItems) {
    await db.schema.createTable("user_archidekt_deck_items", (t) => {
      t.uuid("id").primary().defaultTo(db.raw("(lower(hex(randomblob(16))))"));
      t.uuid("user_id").notNullable().references("id").inTable("users").onDelete("CASCADE");
      t.string("deck_id").notNullable();
      t.string("card_name").notNullable();
      t.string("list_type").notNullable();
      t.string("set_code").defaultTo("");
      t.boolean("is_foil").defaultTo(false);
      t.integer("quantity").defaultTo(1);
      t.string("source").defaultTo("archidekt");
      t.timestamps(true, true);
      // We aggregate by card, list, set, foil to diff against user_cards
      t.unique(["user_id", "deck_id", "card_name", "list_type", "set_code", "is_foil"]);
    });
  } else {
    const hasSourceItems = await db.schema.hasColumn("user_archidekt_deck_items", "source");
    if (!hasSourceItems) {
      await db.schema.alterTable("user_archidekt_deck_items", (t) => {
        t.string("source").defaultTo("archidekt");
      });
    }
  }

  // Create user_deck_dismissals table for Deck Updater exclusions
  const hasDismissals = await db.schema.hasTable("user_deck_dismissals");
  if (!hasDismissals) {
    await db.schema.createTable("user_deck_dismissals", (t) => {
      t.increments("id").primary();
      t.uuid("user_id").notNullable().references("id").inTable("users").onDelete("CASCADE");
      t.string("deck_id").notNullable();
      t.string("suggestion_id").notNullable();
      t.timestamps(true, true);
    });
  }

  // Create user_land_preferences table for Land Suggester preferences
  const hasLandPrefs = await db.schema.hasTable("user_land_preferences");
  if (!hasLandPrefs) {
    await db.schema.createTable("user_land_preferences", (t) => {
      t.uuid("user_id").primary().references("id").inTable("users").onDelete("CASCADE");
      t.json("preferences").notNullable();
      t.timestamps(true, true);
    });
  }

  const hasPackages = await db.schema.hasTable("packages");
  if (!hasPackages) {
    await db.schema.createTable("packages", (t) => {
      t.uuid("id").primary().defaultTo(db.raw("(lower(hex(randomblob(16))))"));
      t.uuid("user_id").notNullable().references("id").inTable("users");
      t.string("name").notNullable();
      t.json("cards");
      t.boolean("is_public").defaultTo(false);
      t.string("visibility").defaultTo("me"); // 'me', 'playgroups', 'everyone'
      t.timestamps(true, true);
    });
// console.log(" Created packages table");
  } else {
    // Migration for visibility column
    const hasVisibility = await db.schema.hasColumn("packages", "visibility");
    if (!hasVisibility) {
      await db.schema.table("packages", (t) => {
        t.string("visibility").defaultTo("me");
      });
      // Migrate existing public packages to 'everyone'
      await db("packages").where({ is_public: true }).update({ visibility: "everyone" });
// console.log(" Added visibility column to packages table");
    }
  }

  const hasUserPresets = await db.schema.hasTable("user_presets");
  if (!hasUserPresets) {
    await db.schema.createTable("user_presets", (t) => {
      t.uuid("id").primary().defaultTo(db.raw("(lower(hex(randomblob(16))))"));
      t.uuid("user_id").notNullable().references("id").inTable("users");
      t.string("name").notNullable();
      t.string("description");
      t.json("landCycles");
      t.json("packages");
      t.json("cards");
      t.timestamps(true, true);
      t.unique(["user_id", "name"]); // Prevent duplicate names per user
    });
  }

  // Add cards column if it doesn't exist (for existing databases)
  const hasCardsColumn = await db.schema.hasColumn("user_presets", "cards");
  if (!hasCardsColumn) {
    await db.schema.table("user_presets", (t) => {
      t.json("cards");
    });
// console.log(" Added cards column to user_presets table");
  }

  // Create default presets table for built-in presets visible to all users
  const hasDefaultPresets = await db.schema.hasTable("default_presets");
  if (!hasDefaultPresets) {
    await db.schema.createTable("default_presets", (t) => {
      t.uuid("id").primary().defaultTo(db.raw("(lower(hex(randomblob(16))))"));
      t.string("name").notNullable();
      t.string("description");
      t.json("landCycles");
      t.json("packages");
      t.timestamps(true, true);
      t.unique("name"); // Prevent duplicate names
    });
  }

  // Create user_proxy_arts table for saved MPCFill selections per card
  const hasUserProxyArts = await db.schema.hasTable("user_proxy_arts");
  if (!hasUserProxyArts) {
    await db.schema.createTable("user_proxy_arts", (t) => {
      t.uuid("id").primary().defaultTo(db.raw("(lower(hex(randomblob(16))))"));
      t.uuid("user_id").notNullable().references("id").inTable("users").onDelete("CASCADE");
      t.string("card_name").notNullable();
      t.string("mpcfill_id").nullable();
      t.string("mpcfill_name").nullable();
      t.string("mpcfill_query").nullable();
      t.timestamps(true, true);
      t.unique(["user_id", "card_name"]);
    });
  }

  // Create user_cards table for collection tracking (Owned, Wishlist, Tradelist)
  const hasUserCards = await db.schema.hasTable("user_cards");
  if (!hasUserCards) {
    await db.schema.raw(`
      CREATE TABLE "user_cards" (
        "id" char(36) default (lower(hex(randomblob(16)))), 
        "user_id" char(36) not null, 
        "card_name" varchar(255) not null, 
        "list_type" varchar(255) not null, 
        "quantity" integer default '1', 
        "set_code" varchar(255) default '', 
        "collector_number" varchar(255) default '', 
        "is_foil" boolean default '0', 
        "any_printing" boolean default '1', 
        "card_condition" varchar(255) default 'NM', 
        "card_language" varchar(255) default 'EN', 
        "is_proxy" boolean default '0', 
        "market_price" float default '0', 
        "max_price_threshold" float, 
        "target_owner_id" char(36), 
        "created_at" datetime not null default CURRENT_TIMESTAMP, 
        "updated_at" datetime not null default CURRENT_TIMESTAMP, 
        foreign key("user_id") references "users"("id") ON DELETE CASCADE, 
        foreign key("target_owner_id") references "users"("id") ON DELETE CASCADE, 
        primary key ("id"),
        UNIQUE("user_id", "card_name", "list_type", "set_code", "is_foil", "card_condition", "card_language", "is_proxy")
      )
    `);
// console.log(" Created user_cards table");
  } else {
    // Run schema migration if card_condition column is missing
    const hasConditionColumn = await db.schema.hasColumn("user_cards", "card_condition");
    if (!hasConditionColumn) {
// console.log(" Migrating user_cards table to add Cardsphere features (condition, language)...");
      
      // 1. Rename old table
      await db.schema.renameTable("user_cards", "user_cards_temp");
      
      // 2. Create new table with updated schema
      await db.schema.createTable("user_cards", (t) => {
        t.uuid("id").primary().defaultTo(db.raw("(lower(hex(randomblob(16))))"));
        t.uuid("user_id").notNullable().references("id").inTable("users");
        t.string("card_name").notNullable();
        t.string("list_type").notNullable();
        t.integer("quantity").defaultTo(1);
        t.string("set_code").defaultTo("");
        t.string("collector_number").defaultTo("");
        t.boolean("is_foil").defaultTo(false);
        t.boolean("any_printing").defaultTo(true);
        t.string("card_condition").defaultTo("NM");
        t.string("card_language").defaultTo("EN");
        t.boolean("is_proxy").defaultTo(false);
        t.decimal("market_price", 10, 2).defaultTo(0);
        t.decimal("max_price_threshold", 10, 2);
        t.uuid("target_owner_id").references("id").inTable("users");
        t.timestamps(true, true);
        t.unique(["user_id", "card_name", "list_type", "set_code", "is_foil", "card_condition", "card_language", "is_proxy"]);
      });
      
      // 3. Migrate data
      const oldRows = await db("user_cards_temp");
// console.log(` Found ${oldRows.length} old user cards to migrate.`);
      
      // Check which columns actually existed in temp table to avoid select errors
      const hasTempMarketPrice = await db.schema.hasColumn("user_cards_temp", "market_price");
      const hasTempMaxPrice = await db.schema.hasColumn("user_cards_temp", "max_price_threshold");
      const hasTempTargetOwner = await db.schema.hasColumn("user_cards_temp", "target_owner_id");
      
      for (const row of oldRows) {
        await db("user_cards").insert({
          id: row.id,
          user_id: row.user_id,
          card_name: row.card_name,
          list_type: row.list_type,
          quantity: row.quantity || 1,
          set_code: row.set_code || "",
          collector_number: row.collector_number || "",
          is_foil: !!row.is_foil,
          any_printing: true,
          card_condition: "NM",
          card_language: "EN",
          is_proxy: false,
          market_price: hasTempMarketPrice ? (row.market_price || 0) : 0,
          max_price_threshold: hasTempMaxPrice ? (row.max_price_threshold || null) : null,
          target_owner_id: hasTempTargetOwner ? (row.target_owner_id || null) : null,
          created_at: row.created_at || db.fn.now(),
          updated_at: row.updated_at || db.fn.now()
        });
      }
      
      // 4. Drop temp table
      await db.schema.dropTable("user_cards_temp");
// console.log(" Successfully migrated user_cards schema!");
    } else {
      // Check for any_printing migration specifically
      const hasAnyPrintingColumn = await db.schema.hasColumn("user_cards", "any_printing");
      if (!hasAnyPrintingColumn) {
// console.log(" Migrating user_cards table to add any_printing...");
        
        // Drop the old unique index to prevent name collision when recreating the table
        await db.schema.alterTable("user_cards", (t) => {
          t.dropUnique(["user_id", "card_name", "list_type", "set_code", "is_foil", "card_condition", "card_language"]);
        });
        
        await db.schema.renameTable("user_cards", "user_cards_temp");
        
        await db.schema.createTable("user_cards", (t) => {
          t.uuid("id").primary().defaultTo(db.raw("(lower(hex(randomblob(16))))"));
          t.uuid("user_id").notNullable().references("id").inTable("users");
          t.string("card_name").notNullable();
          t.string("list_type").notNullable();
          t.integer("quantity").defaultTo(1);
          t.string("set_code").defaultTo("");
          t.string("collector_number").defaultTo("");
          t.boolean("is_foil").defaultTo(false);
          t.boolean("any_printing").defaultTo(true);
          t.string("card_condition").defaultTo("NM");
          t.string("card_language").defaultTo("EN");
          t.boolean("is_proxy").defaultTo(false);
          t.decimal("market_price", 10, 2).defaultTo(0);
          t.decimal("max_price_threshold", 10, 2);
          t.uuid("target_owner_id").references("id").inTable("users");
          t.timestamps(true, true);
          t.unique(["user_id", "card_name", "list_type", "set_code", "is_foil", "card_condition", "card_language", "is_proxy"]);
        });
        
        const oldRows = await db("user_cards_temp");
// console.log(` Found ${oldRows.length} old user cards to migrate for any_printing.`);
        
        for (const row of oldRows) {
          await db("user_cards").insert({
            id: row.id,
            user_id: row.user_id,
            card_name: row.card_name,
            list_type: row.list_type,
            quantity: row.quantity || 1,
            set_code: row.set_code || "",
            collector_number: row.collector_number || "",
            is_foil: !!row.is_foil,
            any_printing: true,
            card_condition: row.card_condition || "NM",
            card_language: row.card_language || "EN",
            is_proxy: false,
            market_price: row.market_price || 0,
            max_price_threshold: row.max_price_threshold || null,
            target_owner_id: row.target_owner_id || null,
            created_at: row.created_at || db.fn.now(),
            updated_at: row.updated_at || db.fn.now()
          });
        }
        
        await db.schema.dropTable("user_cards_temp");
// console.log(" Successfully migrated user_cards for any_printing!");
      } else {
        // Check for is_proxy migration
        const hasIsProxyColumn = await db.schema.hasColumn("user_cards", "is_proxy");
        if (!hasIsProxyColumn) {
// console.log(" Migrating user_cards table to add is_proxy...");
          
          await db.schema.renameTable("user_cards", "user_cards_temp");
          
          await db.schema.createTable("user_cards", (t) => {
            t.uuid("id").primary().defaultTo(db.raw("(lower(hex(randomblob(16))))"));
            t.uuid("user_id").notNullable().references("id").inTable("users");
            t.string("card_name").notNullable();
            t.string("list_type").notNullable();
            t.integer("quantity").defaultTo(1);
            t.string("set_code").defaultTo("");
            t.string("collector_number").defaultTo("");
            t.boolean("is_foil").defaultTo(false);
            t.boolean("any_printing").defaultTo(true);
            t.string("card_condition").defaultTo("NM");
            t.string("card_language").defaultTo("EN");
            t.boolean("is_proxy").defaultTo(false);
            t.decimal("market_price", 10, 2).defaultTo(0);
            t.decimal("max_price_threshold", 10, 2);
            t.uuid("target_owner_id").references("id").inTable("users");
            t.timestamps(true, true);
            t.unique(["user_id", "card_name", "list_type", "set_code", "is_foil", "card_condition", "card_language", "is_proxy"]);
          });
          
          const oldRows = await db("user_cards_temp");
// console.log(` Found ${oldRows.length} old user cards to migrate for is_proxy.`);
          
          for (const row of oldRows) {
            await db("user_cards").insert({
              id: row.id,
              user_id: row.user_id,
              card_name: row.card_name,
              list_type: row.list_type,
              quantity: row.quantity || 1,
              set_code: row.set_code || "",
              collector_number: row.collector_number || "",
              is_foil: !!row.is_foil,
              any_printing: !!row.any_printing,
              card_condition: row.card_condition || "NM",
              card_language: row.card_language || "EN",
              is_proxy: false,
              market_price: row.market_price || 0,
              max_price_threshold: row.max_price_threshold || null,
              target_owner_id: row.target_owner_id || null,
              created_at: row.created_at || db.fn.now(),
              updated_at: row.updated_at || db.fn.now()
            });
          }
          
          await db.schema.dropTable("user_cards_temp");
// console.log(" Successfully migrated user_cards for is_proxy!");
        }
      }
    }
  }

  // sync_printing remembers which printing a deck sync asked for ("SET|foil"), so the
  // row is still found after the user edits it. Existing rows get it if they still match.
  const hasSyncPrinting = await db.schema.hasColumn("user_cards", "sync_printing");
  if (!hasSyncPrinting) {
    await db.schema.alterTable("user_cards", (t) => {
      t.string("sync_printing");
    });
    await db.raw(`
      UPDATE user_cards
      SET sync_printing = COALESCE(set_code, '') || '|' || COALESCE(is_foil, 0)
      WHERE card_condition = 'NM' AND card_language = 'EN' AND EXISTS (
        SELECT 1 FROM user_archidekt_deck_items di
        WHERE di.user_id = user_cards.user_id
          AND di.card_name = user_cards.card_name
          AND di.list_type = user_cards.list_type
          AND COALESCE(di.set_code, '') = COALESCE(user_cards.set_code, '')
          AND COALESCE(di.is_foil, 0) = COALESCE(user_cards.is_foil, 0)
      )
    `);
  }

  // Create DB performance indices for fast trade/collection lookups
  try {
    await db.raw('CREATE INDEX IF NOT EXISTS idx_user_cards_user_list ON user_cards (user_id, list_type);');
    await db.raw('CREATE INDEX IF NOT EXISTS idx_user_cards_list_name ON user_cards (list_type, card_name);');
  } catch (e) {
    console.warn("️ Could not create user_cards indexes:", e.message);
  }

  // Drop legacy playgroups tables if they exist
  try {
    await db.schema.dropTableIfExists("playgroup_invites");
    await db.schema.dropTableIfExists("playgroup_members");
    await db.schema.dropTableIfExists("playgroups");
  } catch (e) {
    console.warn("Could not drop legacy playgroup tables:", e.message);
  }

  // Create Friends system tables
  const hasFriendRequests = await db.schema.hasTable("friend_requests");
  if (!hasFriendRequests) {
    await db.schema.createTable("friend_requests", (t) => {
      t.uuid("id").primary().defaultTo(db.raw("(lower(hex(randomblob(16))))"));
      t.uuid("sender_id").notNullable().references("id").inTable("users").onDelete("CASCADE");
      t.uuid("receiver_id").notNullable().references("id").inTable("users").onDelete("CASCADE");
      t.string("status").defaultTo("pending"); // 'pending', 'declined'
      t.timestamps(true, true);
      t.unique(["sender_id", "receiver_id"]);
    });
  }

  const hasFriends = await db.schema.hasTable("friends");
  if (!hasFriends) {
    await db.schema.createTable("friends", (t) => {
      t.uuid("id").primary().defaultTo(db.raw("(lower(hex(randomblob(16))))"));
      t.uuid("user_id").notNullable().references("id").inTable("users").onDelete("CASCADE");
      t.uuid("friend_id").notNullable().references("id").inTable("users").onDelete("CASCADE");
      t.boolean("allow_trading").defaultTo(true);
      t.boolean("allow_proxy_orders").defaultTo(false);
      t.boolean("proxy_orders_forced").notNullable().defaultTo(false); // set by an admin, wins over allow_proxy_orders
      t.timestamps(true, true);
      t.unique(["user_id", "friend_id"]);
    });
  } else if (!(await db.schema.hasColumn("friends", "proxy_orders_forced"))) {
    await db.schema.alterTable("friends", (t) => {
      t.boolean("proxy_orders_forced").notNullable().defaultTo(false);
    });
  }

  const hasBlockedUsers = await db.schema.hasTable("blocked_users");
  if (!hasBlockedUsers) {
    await db.schema.createTable("blocked_users", (t) => {
      t.uuid("id").primary().defaultTo(db.raw("(lower(hex(randomblob(16))))"));
      t.uuid("user_id").notNullable().references("id").inTable("users").onDelete("CASCADE");
      t.uuid("blocked_id").notNullable().references("id").inTable("users").onDelete("CASCADE");
      t.timestamp("created_at").defaultTo(db.fn.now());
      t.unique(["user_id", "blocked_id"]);
    });
  }

  const hasDirectMessages = await db.schema.hasTable("direct_messages");
  if (!hasDirectMessages) {
    await db.schema.createTable("direct_messages", (t) => {
      t.uuid("id").primary().defaultTo(db.raw("(lower(hex(randomblob(16))))"));
      t.uuid("sender_id").notNullable().references("id").inTable("users").onDelete("CASCADE");
      t.uuid("recipient_id").notNullable().references("id").inTable("users").onDelete("CASCADE");
      t.text("content").notNullable();
      t.string("message_type").notNullable().defaultTo("text"); // 'text', 'iou'
      t.json("metadata").nullable(); // e.g. { iou_id, amount, card_name, ... }
      t.timestamp("read_at").nullable();
      t.timestamp("created_at").defaultTo(db.fn.now());
    });
    try {
      await db.raw("CREATE INDEX IF NOT EXISTS idx_dm_pair_created ON direct_messages (sender_id, recipient_id, created_at);");
      await db.raw("CREATE INDEX IF NOT EXISTS idx_dm_recipient_unread ON direct_messages (recipient_id, read_at);");
    } catch (e) {
      console.warn("Could not create direct_messages indexes:", e.message);
    }
  } else {
    const hasMessageType = await db.schema.hasColumn("direct_messages", "message_type");
    if (!hasMessageType) {
      await db.schema.alterTable("direct_messages", (t) => {
        t.string("message_type").notNullable().defaultTo("text");
      });
    }
    const hasMetadata = await db.schema.hasColumn("direct_messages", "metadata");
    if (!hasMetadata) {
      await db.schema.alterTable("direct_messages", (t) => {
        t.json("metadata").nullable();
      });
    }
  }

  const hasProxyOrders = await db.schema.hasTable("proxy_orders");
  if (!hasProxyOrders) {
    await db.schema.createTable("proxy_orders", (t) => {
      t.increments("id").primary();
      t.uuid("user_id").nullable().references("id").inTable("users").onDelete("SET NULL");
      t.string("title").nullable();
      t.string("status").defaultTo("confirmed"); // 'open', 'locked', 'ordered', 'confirmed'
      t.integer("total_cards").defaultTo(0);
      t.decimal("total_cost", 10, 2).defaultTo(0);
      t.json("cards").nullable();
      t.timestamps(true, true);
    });
  } else {
    const hasUserId = await db.schema.hasColumn("proxy_orders", "user_id");
    if (!hasUserId) {
      await db.schema.alterTable("proxy_orders", (t) => {
        t.uuid("user_id").nullable().references("id").inTable("users").onDelete("SET NULL");
      });
    }
    const hasTitle = await db.schema.hasColumn("proxy_orders", "title");
    if (!hasTitle) {
      await db.schema.alterTable("proxy_orders", (t) => {
        t.string("title").nullable();
      });
    }
    const hasTotalCards = await db.schema.hasColumn("proxy_orders", "total_cards");
    if (!hasTotalCards) {
      await db.schema.alterTable("proxy_orders", (t) => {
        t.integer("total_cards").defaultTo(0);
        t.decimal("total_cost", 10, 2).defaultTo(0);
      });
    }
    const hasCardsCol = await db.schema.hasColumn("proxy_orders", "cards");
    if (!hasCardsCol) {
      await db.schema.alterTable("proxy_orders", (t) => {
        t.json("cards").nullable();
      });
    }
  }

  // IOUs logged from chat for cards given outside of a trade
  const hasTradeIous = await db.schema.hasTable("trade_ious");
  if (!hasTradeIous) {
    await db.schema.createTable("trade_ious", (t) => {
      t.uuid("id").primary().defaultTo(db.raw("(lower(hex(randomblob(16))))"));
      t.uuid("creator_id").notNullable().references("id").inTable("users").onDelete("CASCADE");
      t.uuid("creditor_id").notNullable().references("id").inTable("users").onDelete("CASCADE"); // Given card / owed value
      t.uuid("debtor_id").notNullable().references("id").inTable("users").onDelete("CASCADE");   // Received card / owes value
      t.decimal("amount", 10, 2).notNullable();
      t.string("card_name").nullable();
      t.string("card_set").nullable();
      t.string("card_collector_number").nullable();
      t.string("card_image_url").nullable();
      t.text("notes").nullable();
      t.string("status").notNullable().defaultTo("pending"); // 'pending', 'confirmed', 'declined', 'cancelled', 'settled'
      t.uuid("message_id").nullable().references("id").inTable("direct_messages").onDelete("SET NULL");
      t.timestamps(true, true);
    });

    try {
      await db.raw("CREATE INDEX IF NOT EXISTS idx_ious_parties_status ON trade_ious (creditor_id, debtor_id, status);");
      await db.raw("CREATE INDEX IF NOT EXISTS idx_ious_creator ON trade_ious (creator_id, created_at);");
    } catch (e) {
      console.warn("Could not create trade_ious indexes:", e.message);
    }
  }

  // Trades system
  const hasTrades = await db.schema.hasTable("trades");
  if (!hasTrades) {
    await db.schema.createTable("trades", (t) => {
      t.uuid("id").primary().defaultTo(db.raw("(lower(hex(randomblob(16))))"));
      t.uuid("sender_id").notNullable().references("id").inTable("users");
      t.uuid("receiver_id").notNullable().references("id").inTable("users");
      t.string("status").defaultTo("proposed"); // 'proposed', 'countered', 'accepted', 'completed', 'cancelled', 'declined'
      t.timestamps(true, true);
    });
// console.log(" Created trades table");
  }

  const hasTradeItems = await db.schema.hasTable("trade_items");
  if (!hasTradeItems) {
    await db.schema.createTable("trade_items", (t) => {
      t.uuid("id").primary().defaultTo(db.raw("(lower(hex(randomblob(16))))"));
      t.uuid("trade_id").notNullable().references("id").inTable("trades").onDelete("CASCADE");
      t.uuid("user_id").notNullable().references("id").inTable("users"); // The user giving the card
      t.string("card_name").notNullable();
      t.integer("quantity").defaultTo(1);
      t.string("set_code").defaultTo("");
      t.string("collector_number").defaultTo("");
      t.boolean("is_foil").defaultTo(false);
      t.decimal("price", 10, 2).defaultTo(0);
      // Set when a party removes this card from their own lists before the trade is completed,
      // so "complete" doesn't remove it a second time.
      t.boolean("giver_removed").defaultTo(false);    // giver removed it from their collection
      t.boolean("receiver_removed").defaultTo(false); // receiver removed it from their wishlist
      t.timestamps(true, true);
    });
// console.log(" Created trade_items table");
  } else {
    const hasPriceColumn = await db.schema.hasColumn("trade_items", "price");
    if (!hasPriceColumn) {
      await db.schema.alterTable("trade_items", (t) => {
        t.decimal("price", 10, 2).defaultTo(0);
      });
// console.log(" Added price column to trade_items table");
    }
    for (const col of ["giver_removed", "receiver_removed"]) {
      const hasCol = await db.schema.hasColumn("trade_items", col);
      if (!hasCol) {
        await db.schema.alterTable("trade_items", (t) => {
          t.boolean(col).defaultTo(false);
        });
      }
    }
  }

  // Analytics & Feature Usage Tracking tables
  const hasAnalyticsEvents = await db.schema.hasTable("analytics_events");
  if (!hasAnalyticsEvents) {
    await db.schema.createTable("analytics_events", (t) => {
      t.uuid("id").primary().defaultTo(db.raw("(lower(hex(randomblob(16))))"));
      t.uuid("user_id").nullable().references("id").inTable("users").onDelete("SET NULL");
      t.boolean("is_guest").defaultTo(false);
      t.string("feature_name", 64).notNullable();
      t.string("action", 64).notNullable();
      t.json("metadata").nullable();
      t.timestamp("created_at").defaultTo(db.fn.now());
    });
  }

  try {
    await db.raw('CREATE INDEX IF NOT EXISTS idx_analytics_events_created ON analytics_events (created_at);');
    await db.raw('CREATE INDEX IF NOT EXISTS idx_analytics_events_feature_created ON analytics_events (feature_name, created_at);');
  } catch (e) {
    console.warn("Could not create analytics_events indexes:", e.message);
  }

  const hasUserFeatureMonthly = await db.schema.hasTable("user_feature_monthly");
  if (!hasUserFeatureMonthly) {
    await db.schema.createTable("user_feature_monthly", (t) => {
      t.increments("id").primary();
      t.uuid("user_id").nullable().references("id").inTable("users").onDelete("CASCADE");
      t.boolean("is_guest").defaultTo(false);
      t.string("feature_name", 64).notNullable();
      t.string("year_month", 7).notNullable(); // 'YYYY-MM'
      t.integer("usage_count").defaultTo(1);
      t.timestamp("first_used_at").defaultTo(db.fn.now());
      t.timestamp("last_used_at").defaultTo(db.fn.now());
    });
  }

  try {
    await db.raw('CREATE UNIQUE INDEX IF NOT EXISTS idx_ufm_user_feature_month ON user_feature_monthly (user_id, feature_name, year_month) WHERE user_id IS NOT NULL;');
    await db.raw('CREATE UNIQUE INDEX IF NOT EXISTS idx_ufm_guest_feature_month ON user_feature_monthly (feature_name, year_month) WHERE user_id IS NULL;');
    await db.raw('CREATE INDEX IF NOT EXISTS idx_ufm_feature_month ON user_feature_monthly (feature_name, year_month);');
    await db.raw('CREATE INDEX IF NOT EXISTS idx_ufm_user ON user_feature_monthly (user_id);');
  } catch (e) {
    console.warn("Could not create user_feature_monthly indexes:", e.message);
  }

  // Automatic 90-day retention pruning of raw clickstream events
  try {
    await db("analytics_events")
      .where("created_at", "<", db.raw("datetime('now', '-90 days')"))
      .del();
  } catch (e) {
    // Ignore in tests or if empty
  }
}

export async function pruneOldAnalyticsEvents() {
  try {
    return await db("analytics_events")
      .where("created_at", "<", db.raw("datetime('now', '-90 days')"))
      .del();
  } catch (e) {
    console.warn("Failed to prune old analytics events:", e.message);
    return 0;
  }
}
