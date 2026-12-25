const fs = require('fs');
const path = require('path');

let sqlite3;
try {
  sqlite3 = require('sqlite3').verbose();
} catch (e) {
  console.warn("[Database] 'sqlite3' native module could not be loaded. Falling back to pure JavaScript JSON database driver!");
}

class Sqlite3Driver {
  constructor(filePath) {
    this.path = filePath || 'json.sqlite';
    this.db = null;
    this.connectPromise = this._connect();
  }

  _connect() {
    return new Promise((resolve, reject) => {
      this.db = new sqlite3.Database(this.path, (err) => {
        if (err) {
          console.error(`[Sqlite3Driver] Database connection failed: ${err.message}`);
          reject(err);
        } else {
          resolve();
        }
      });
    });
  }

  async connect() {
    await this.connectPromise;
  }

  async prepare(table) {
    await this.connect();
    return new Promise((resolve, reject) => {
      this.db.run(`CREATE TABLE IF NOT EXISTS "${table}" (ID TEXT PRIMARY KEY, json TEXT)`, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  async getAllRows(table) {
    await this.connect();
    return new Promise((resolve, reject) => {
      this.db.all(`SELECT * FROM "${table}"`, (err, rows) => {
        if (err) return reject(err);
        const data = (rows || []).map((row) => ({
          id: row.ID,
          value: JSON.parse(row.json),
        }));
        resolve(data);
      });
    });
  }

  async getRowByKey(table, key) {
    await this.connect();
    return new Promise((resolve, reject) => {
      this.db.get(`SELECT json FROM "${table}" WHERE ID = ?`, [key], (err, row) => {
        if (err) return reject(err);
        if (row != null) {
          resolve([JSON.parse(row.json), true]);
        } else {
          resolve([null, false]);
        }
      });
    });
  }

  async setRowByKey(table, key, value, update) {
    await this.connect();
    const stringifiedJson = JSON.stringify(value);
    return new Promise((resolve, reject) => {
      if (update) {
        this.db.run(`UPDATE "${table}" SET json = ? WHERE ID = ?`, [stringifiedJson, key], (err) => {
          if (err) reject(err);
          else resolve(value);
        });
      } else {
        this.db.run(`INSERT INTO "${table}" (ID, json) VALUES (?, ?)`, [key, stringifiedJson], (err) => {
          if (err) reject(err);
          else resolve(value);
        });
      }
    });
  }

  async deleteAllRows(table) {
    await this.connect();
    return new Promise((resolve, reject) => {
      this.db.run(`DELETE FROM "${table}"`, function (err) {
        if (err) reject(err);
        else resolve(this.changes);
      });
    });
  }

  async deleteRowByKey(table, key) {
    await this.connect();
    return new Promise((resolve, reject) => {
      this.db.run(`DELETE FROM "${table}" WHERE ID = ?`, [key], function (err) {
        if (err) reject(err);
        else resolve(this.changes);
      });
    });
  }
}

class JsonFileDriver {
  constructor(filePath) {
    this.filePath = filePath || 'json_database.json';
    this.data = {};
    this.readPromise = this._init();
  }

  async _init() {
    try {
      if (fs.existsSync(this.filePath)) {
        const fileContent = fs.readFileSync(this.filePath, 'utf8');
        this.data = JSON.parse(fileContent);
      } else {
        this.data = {};
        fs.writeFileSync(this.filePath, JSON.stringify(this.data), 'utf8');
      }
    } catch (e) {
      console.error("[JsonFileDriver] Failed to initialize file database:", e);
      this.data = {};
    }
  }

  async save() {
    await this.readPromise;
    try {
      fs.writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), 'utf8');
    } catch (e) {
      console.error("[JsonFileDriver] Failed to save file database:", e);
    }
  }

  async prepare(table) {
    await this.readPromise;
    if (!this.data[table]) {
      this.data[table] = {};
      await this.save();
    }
  }

  async getAllRows(table) {
    await this.readPromise;
    const tableData = this.data[table] || {};
    return Object.keys(tableData).map(key => ({
      id: key,
      value: tableData[key]
    }));
  }

  async getRowByKey(table, key) {
    await this.readPromise;
    const tableData = this.data[table] || {};
    if (key in tableData) {
      return [tableData[key], true];
    } else {
      return [null, false];
    }
  }

  async setRowByKey(table, key, value, update) {
    await this.readPromise;
    if (!this.data[table]) {
      this.data[table] = {};
    }
    this.data[table][key] = value;
    await this.save();
    return value;
  }

  async deleteAllRows(table) {
    await this.readPromise;
    const tableData = this.data[table] || {};
    const count = Object.keys(tableData).length;
    this.data[table] = {};
    await this.save();
    return count;
  }

  async deleteRowByKey(table, key) {
    await this.readPromise;
    const tableData = this.data[table] || {};
    let changes = 0;
    if (key in tableData) {
      delete tableData[key];
      changes = 1;
      await this.save();
    }
    return changes;
  }
}

let _engineLoggedOnce = false;

class HybridSqliteDriver {
  constructor(filePath) {
    if (sqlite3) {
      if (!_engineLoggedOnce) {
        console.log("[Database] Using SQLite3 database engine.");
        _engineLoggedOnce = true;
      }
      this.engine = new Sqlite3Driver(filePath || 'json.sqlite');
    } else {
      if (!_engineLoggedOnce) {
        console.log("[Database] Using pure JavaScript JSON database engine.");
        _engineLoggedOnce = true;
      }
      this.engine = new JsonFileDriver(filePath || 'json_database.json');
    }
  }

  async prepare(table) {
    return this.engine.prepare(table);
  }
  async getAllRows(table) {
    return this.engine.getAllRows(table);
  }
  async getRowByKey(table, key) {
    return this.engine.getRowByKey(table, key);
  }
  async setRowByKey(table, key, value, update) {
    return this.engine.setRowByKey(table, key, value, update);
  }
  async deleteAllRows(table) {
    return this.engine.deleteAllRows(table);
  }
  async deleteRowByKey(table, key) {
    return this.engine.deleteRowByKey(table, key);
  }
}

module.exports = HybridSqliteDriver;
