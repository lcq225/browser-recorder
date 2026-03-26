const fs = require('fs');

class ScriptPlayer {
  constructor(options = {}) {
    this.script = null;
    this.browser = null;
    this.page = null;
    this.options = {
      headless: true,
      timeout: 30000,
      retryCount: 2,
      retryDelay: 1000,
      ...options
    };
  }

  async load(scriptPath) {
    const content = fs.readFileSync(scriptPath, 'utf-8');
    this.script = JSON.parse(content);
    this.validate();
    return this.script;
  }

  async loadFromString(scriptJson) {
    this.script = JSON.parse(scriptJson);
    this.validate();
    return this.script;
  }

  validate() {
    if (!this.script) {
      throw new Error('No script loaded');
    }
    if (!this.script.metadata || !this.script.actions) {
      throw new Error('Invalid script format: missing metadata or actions');
    }
    if (!Array.isArray(this.script.actions)) {
      throw new Error('Invalid script format: actions must be an array');
    }
  }

  async execute(playwright) {
    if (!this.script) {
      throw new Error('No script loaded');
    }

    this.browser = await playwright.chromium.launch({
      headless: this.options.headless
    });

    const context = await this.browser.newContext();
    this.page = await context.newPage();

    if (this.script.metadata.url) {
      await this.page.goto(this.script.metadata.url, { 
        waitUntil: 'networkidle' 
      });
    }

    const results = [];
    
    for (let i = 0; i < this.script.actions.length; i++) {
      const action = this.script.actions[i];
      
      try {
        const result = await this.executeAction(action);
        results.push({
          index: i,
          action,
          success: true,
          result
        });
        
        this.onProgress?.(i, action);
        
      } catch (error) {
        results.push({
          index: i,
          action,
          success: false,
          error: error.message
        });
        
        if (!this.options.retryCount) {
          throw error;
        }
        
        let retrySuccess = false;
        for (let r = 0; r < this.options.retryCount; r++) {
          await this.delay(this.options.retryDelay);
          try {
            const result = await this.executeAction(action);
            results[results.length - 1] = {
              index: i,
              action,
              success: true,
              result,
              retry: r + 1
            };
            retrySuccess = true;
            break;
          } catch (e) {}
        }
        
        if (!retrySuccess) {
          throw error;
        }
      }
    }

    return {
      metadata: this.script.metadata,
      results,
      summary: {
        total: results.length,
        succeeded: results.filter(r => r.success).length,
        failed: results.filter(r => !r.success).length
      }
    };
  }

  async executeAction(action) {
    const executor = {
      navigate: () => this.executeNavigate(action),
      click: () => this.executeClick(action),
      input: () => this.executeInput(action),
      select: () => this.executeSelect(action),
      checkbox: () => this.executeCheckbox(action),
      scroll: () => this.executeScroll(action),
      hover: () => this.executeHover(action),
      keypress: () => this.executeKeypress(action),
      wait: () => this.executeWait(action)
    };

    const fn = executor[action.type];
    if (!fn) {
      throw new Error(`Unknown action type: ${action.type}`);
    }

    return fn(action);
  }

  async findElement(selector) {
    if (!selector) return null;

    const strategies = [];

    if (selector.semantic?.testid) {
      strategies.push(async () => {
        return await this.page.$(`[data-testid="${selector.semantic.testid}"]`) ||
               await this.page.$(`[data-test="${selector.semantic.testid}"]`);
      });
    }

    if (selector.css) {
      strategies.push(async () => this.page.$(selector.css));
    }

    if (selector.xpath) {
      strategies.push(async () => {
        return await this.page.$x(selector.xpath).then(els => els[0]);
      });
    }

    for (const strategy of strategies) {
      const element = await strategy();
      if (element) return element;
    }

    return null;
  }

  async executeNavigate(action) {
    if (action.value) {
      await this.page.goto(action.value, { waitUntil: 'networkidle' });
    }
  }

  async executeClick(action) {
    const element = await this.findElement(action.selector);
    if (!element) {
      throw new Error(`Element not found: ${action.selector?.css || 'unknown'}`);
    }
    await element.click();
  }

  async executeInput(action) {
    const element = await this.findElement(action.selector);
    if (!element) {
      throw new Error(`Element not found: ${action.selector?.css || 'unknown'}`);
    }
    
    await element.click();
    await element.fill(action.value);
  }

  async executeSelect(action) {
    const element = await this.findElement(action.selector);
    if (!element) {
      throw new Error(`Element not found: ${action.selector?.css || 'unknown'}`);
    }
    
    await element.selectOption(action.value);
  }

  async executeCheckbox(action) {
    const element = await this.findElement(action.selector);
    if (!element) {
      throw new Error(`Element not found: ${action.selector?.css || 'unknown'}`);
    }
    
    const isChecked = await element.isChecked();
    if (isChecked !== action.value) {
      await element.click();
    }
  }

  async executeScroll(action) {
    if (action.value) {
      await this.page.evaluate(({ x, y }) => {
        window.scrollTo(x, y);
      }, action.value);
    }
  }

  async executeHover(action) {
    const element = await this.findElement(action.selector);
    if (!element) {
      throw new Error(`Element not found: ${action.selector?.css || 'unknown'}`);
    }
    await element.hover();
  }

  async executeKeypress(action) {
    const element = await this.findElement(action.selector) || 
                     await this.page.evaluateHandle(() => document.activeElement);
    await element.press(action.value);
  }

  async executeWait(action) {
    await this.delay(action.value || 1000);
  }

  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.page = null;
    }
  }

  onProgress(index, action) {
    console.log(`[${index + 1}/${this.script.actions.length}] ${action.description || action.type}`);
  }
}

module.exports = { ScriptPlayer };

if (require.main === module) {
  (async () => {
    const playwright = require('playwright');

    const player = new ScriptPlayer({ headless: false });
    
    player.onProgress = (index, action) => {
      console.log(`\n[${index + 1}] ${action.type}: ${action.description || ''}`);
    };

    try {
      const script = await player.load(process.argv[2] || './sample-script.json');
      console.log('Script loaded:', script.metadata.title);
      console.log('Actions:', script.actions.length);
      
      const result = await player.execute(playwright);
      
      console.log('\n--- Results ---');
      console.log(`Total: ${result.summary.total}`);
      console.log(`Succeeded: ${result.summary.succeeded}`);
      console.log(`Failed: ${result.summary.failed}`);
      
      if (result.summary.failed > 0) {
        console.log('\nFailed actions:');
        result.results
          .filter(r => !r.success)
          .forEach(r => {
            console.log(`  - ${r.action.type}: ${r.error}`);
          });
      }
      
    } catch (error) {
      console.error('Error:', error.message);
    } finally {
      await player.close();
    }
  })();
}
