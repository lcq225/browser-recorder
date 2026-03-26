const { ZeroClawAdapter } = require('./zeroclaw');
const { OpenClawAdapter } = require('./openclaw');
const { CoPawAdapter } = require('./copaw');

class ScriptConverter {
  constructor(scriptPath) {
    this.scriptPath = scriptPath;
    this.adapters = {
      zeroclaw: new ZeroClawAdapter(),
      openclaw: new OpenClawAdapter(),
      copaw: new CoPawAdapter()
    };
  }

  async load() {
    for (const adapter of Object.values(this.adapters)) {
      await adapter.load(this.scriptPath);
    }
    return this;
  }

  async loadFromString(jsonString) {
    for (const adapter of Object.values(this.adapters)) {
      await adapter.loadFromString(jsonString);
    }
    return this;
  }

  to(format) {
    const adapter = this.adapters[format?.toLowerCase()];
    if (!adapter) {
      throw new Error(`Unknown format: ${format}. Supported: zeroclaw, openclaw, copaw`);
    }
    return adapter.toZeroclawScript?.() || adapter.toOpenClawScript?.() || adapter.toCopawSkill?.();
  }

  toCommands(format) {
    const adapter = this.adapters[format?.toLowerCase()];
    if (!adapter) {
      throw new Error(`Unknown format: ${format}. Supported: zeroclaw, openclaw, copaw`);
    }
    return adapter.toZeroclawCommands?.() || adapter.toOpenClawCommands?.() || adapter.toCopawActions?.();
  }

  toShellScript(format) {
    const adapter = this.adapters[format?.toLowerCase()];
    if (!adapter) {
      throw new Error(`Unknown format: ${format}. Supported: zeroclaw, openclaw, copaw`);
    }
    return adapter.toCliCommands?.() || adapter.toShellScript?.();
  }

  toAiPrompt(format) {
    const adapter = this.adapters[format?.toLowerCase()];
    if (!adapter) {
      throw new Error(`Unknown format: ${format}. Supported: zeroclaw, openclaw, copaw`);
    }
    return adapter.toAiPrompt?.();
  }

  toJson(format) {
    const result = this.to(format);
    return typeof result === 'object' ? JSON.stringify(result, null, 2) : result;
  }

  static get supportedFormats() {
    return ['zeroclaw', 'openclaw', 'copaw'];
  }

  static get formatDescriptions() {
    return {
      zeroclaw: 'ZeroClaw browser automation tool commands',
      openclaw: 'OpenClaw CLI commands',
      copaw: 'CoPaw browser_use skill format'
    };
  }
}

async function convert(scriptPath, options = {}) {
  const converter = new ScriptConverter(scriptPath);
  await converter.load();

  const { format, output, asCommand } = options;

  if (asCommand && format) {
    return converter.toShellScript(format);
  }

  if (format) {
    return converter.toJson(format);
  }

  const results = {};
  for (const fmt of ScriptConverter.supportedFormats) {
    results[fmt] = converter.to(fmt);
  }
  return results;
}

async function convertToAiPrompt(scriptPath) {
  const converter = new ScriptConverter(scriptPath);
  await converter.load();

  const prompts = {};
  for (const fmt of ScriptConverter.supportedFormats) {
    prompts[fmt] = converter.toAiPrompt(fmt);
  }
  return prompts;
}

module.exports = {
  ScriptConverter,
  ZeroClawAdapter,
  OpenClawAdapter,
  CoPawAdapter,
  convert,
  convertToAiPrompt
};
