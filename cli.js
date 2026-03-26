#!/usr/bin/env node

const { ScriptConverter, convert, convertToAiPrompt } = require('./adapters');
const fs = require('fs');
const path = require('path');

function printUsage() {
  console.log(`
Browser Recorder Script Converter
================================

Usage:
  node cli.js <script.json> [options]

Options:
  --format, -f <format>    Output format: zeroclaw, openclaw, copaw, all (default: all)
  --prompt, -p             Generate AI prompt for each format
  --output, -o <file>      Write output to file instead of stdout
  --command, -c            Output as shell script commands

Examples:
  # Convert to all formats (JSON)
  node cli.js recording.json

  # Convert to ZeroClaw format
  node cli.js recording.json -f zeroclaw

  # Generate shell script for ZeroClaw
  node cli.js recording.json -f zeroclaw -c -o run.sh

  # Generate AI prompts
  node cli.js recording.json -p

Supported Formats:
  zeroclaw  - ZeroClaw browser automation API
  openclaw  - OpenClaw CLI commands  
  copaw     - CoPaw browser_use skill format
`);
}

async function main() {
  const args = process.argv.slice(2);

  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    printUsage();
    process.exit(0);
  }

  const scriptPath = args[0];
  if (!fs.existsSync(scriptPath)) {
    console.error(`Error: File not found: ${scriptPath}`);
    process.exit(1);
  }

  const formatIndex = args.findIndex(a => a === '--format' || a === '-f');
  const format = formatIndex !== -1 ? args[formatIndex + 1] : 'all';

  const outputIndex = args.findIndex(a => a === '--output' || a === '-o');
  const outputFile = outputIndex !== -1 ? args[outputIndex + 1] : null;

  const asCommand = args.includes('--command') || args.includes('-c');
  const asPrompt = args.includes('--prompt') || args.includes('-p');

  try {
    let output;

    if (asPrompt) {
      output = await convertToAiPrompt(scriptPath);
      output = JSON.stringify(output, null, 2);
    } else if (format === 'all') {
      const converter = new ScriptConverter(scriptPath);
      await converter.load();
      const results = {};
      for (const fmt of ScriptConverter.supportedFormats) {
        results[fmt] = converter.to(fmt);
      }
      output = JSON.stringify(results, null, 2);
    } else {
      output = await convert(scriptPath, { format, asCommand });
    }

    if (outputFile) {
      fs.writeFileSync(outputFile, output);
      console.log(`Written to: ${outputFile}`);
    } else {
      console.log(output);
    }

  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}

main();
