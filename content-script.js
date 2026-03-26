(function() {
  'use strict';
  
  const Recorder = {
    isRecording: false,
    actions: [],
    startTime: null,
    eventListener: null,
    
    init() {
      this.eventListener = new EventListener(this);
      this.bindKeyboardShortcuts();
    },
    
    start() {
      if (this.isRecording) return;
      
      this.isRecording = true;
      this.actions = [];
      this.startTime = Date.now();
      this.eventListener.attach();
      
      RecorderPanel.show();
      RecorderPanel.updateStatus('recording');
      
      chrome.runtime.sendMessage({ type: 'START_RECORDING', tabId: chrome.runtime?.id }, () => {});
    },
    
    stop() {
      if (!this.isRecording) return null;
      
      this.isRecording = false;
      this.eventListener.detach();
      
      const script = ScriptGenerator.generate({
        actions: this.actions,
        url: location.href,
        title: document.title,
        duration: Date.now() - this.startTime
      });
      
      RecorderPanel.hide();
      
      chrome.runtime.sendMessage({ type: 'STOP_RECORDING' }, () => {});
      chrome.runtime.sendMessage({ type: 'SAVE_SCRIPT', script }, () => {});
      
      return script;
    },
    
    addAction(action) {
      if (!this.isRecording) return;
      
      const timestamp = Date.now() - this.startTime;
      const id = `action-${String(this.actions.length + 1).padStart(3, '0')}`;
      
      const recordedAction = {
        id,
        ...action,
        timestamp,
        description: this.generateDescription(action)
      };
      
      this.actions.push(recordedAction);
      
      chrome.runtime.sendMessage({ type: 'INCREMENT_ACTION' }, () => {});
      RecorderPanel.updateActionCount(this.actions.length);
    },
    
    generateDescription(action) {
      const descriptions = {
        click: `点击 ${action.selector?.semantic?.text || action.selector?.css || '元素'}`,
        input: `在 ${action.selector?.semantic?.label || action.selector?.css || '输入框'} 中输入: ${action.value}`,
        select: `选择 ${action.selector?.semantic?.label || action.selector?.css || '下拉菜单'}: ${action.value}`,
        checkbox: `${action.value ? '勾选' : '取消勾选'} ${action.selector?.css || '复选框'}`,
        scroll: `滚动页面 (${action.value?.x || 0}, ${action.value?.y || 0})`,
        hover: `鼠标悬停在 ${action.selector?.css || '元素'} 上`,
        keypress: `按下键盘: ${action.value}`,
        navigate: `导航到: ${action.value}`
      };
      return descriptions[action.type] || `执行操作: ${action.type}`;
    },
    
    bindKeyboardShortcuts() {
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && this.isRecording) {
          const script = this.stop();
          if (script) {
            ScriptEditor.show(script);
          }
        }
      });
    }
  };

  const EventListener = function(recorder) {
    this.recorder = recorder;
    this.listeners = [];
  };

  EventListener.prototype.attach = function() {
    const events = [
      { type: 'click', handler: this.handleClick.bind(this), options: true },
      { type: 'input', handler: this.handleInput.bind(this), options: true },
      { type: 'change', handler: this.handleChange.bind(this), options: true },
      { type: 'scroll', handler: this.handleScroll.bind(this), options: { passive: true, capture: true } },
      { type: 'mouseover', handler: this.handleHover.bind(this), options: true },
      { type: 'keydown', handler: this.handleKeypress.bind(this), options: true },
      { type: 'submit', handler: this.handleSubmit.bind(this), options: true }
    ];

    events.forEach(({ type, handler, options }) => {
      document.addEventListener(type, handler, options);
      this.listeners.push({ type, handler, options });
    });
  };

  EventListener.prototype.detach = function() {
    this.listeners.forEach(({ type, handler, options }) => {
      document.removeEventListener(type, handler, options);
    });
    this.listeners = [];
  };

  EventListener.prototype.handleClick = function(e) {
    if (e.target.closest('button, a, [role="button"], input[type="submit"], input[type="button"]')) {
      const selector = SelectorGenerator.generate(e.target);
      this.recorder.addAction({
        type: 'click',
        selector,
        value: null
      });
    }
  };

  EventListener.prototype.handleInput = function(e) {
    const target = e.target;
    if (target.matches('input[type="text"], input[type="email"], input[type="password"], input[type="search"], textarea, [contenteditable="true"]')) {
      if (target.type === 'password') {
        this.recorder.addAction({
          type: 'input',
          selector: SelectorGenerator.generate(target),
          value: '[REDACTED]'
        });
      } else {
        this.recorder.addAction({
          type: 'input',
          selector: SelectorGenerator.generate(target),
          value: target.value
        });
      }
    }
  };

  EventListener.prototype.handleChange = function(e) {
    const target = e.target;
    if (target.matches('select')) {
      this.recorder.addAction({
        type: 'select',
        selector: SelectorGenerator.generate(target),
        value: target.value
      });
    } else if (target.matches('input[type="checkbox"]')) {
      this.recorder.addAction({
        type: 'checkbox',
        selector: SelectorGenerator.generate(target),
        value: target.checked
      });
    }
  };

  EventListener.prototype.handleScroll = function(e) {
    this.recorder.addAction({
      type: 'scroll',
      selector: null,
      value: { x: window.scrollX, y: window.scrollY }
    });
  };

  EventListener.prototype.handleHover = function(e) {
    const selector = SelectorGenerator.generate(e.target);
    this.recorder.addAction({
      type: 'hover',
      selector,
      value: null
    });
  };

  EventListener.prototype.handleKeypress = function(e) {
    if (e.key === 'Enter' && e.target.matches('input[type="text"], input[type="email"], textarea')) {
      const selector = SelectorGenerator.generate(e.target);
      this.recorder.addAction({
        type: 'keypress',
        selector,
        value: 'Enter'
      });
    }
  };

  EventListener.prototype.handleSubmit = function(e) {
    const form = e.target;
    const selector = SelectorGenerator.generate(form);
    this.recorder.addAction({
      type: 'navigate',
      selector,
      value: location.href
    });
  };

  const SelectorGenerator = {
    generate(element) {
      return {
        css: this.generateCSS(element),
        xpath: this.generateXPath(element),
        semantic: this.generateSemantic(element)
      };
    },
    
    generateCSS(element) {
      if (element.id) return `#${element.id}`;
      
      const parts = [];
      let current = element;
      
      while (current && current !== document.body) {
        let selector = current.tagName.toLowerCase();
        
        if (current.className && typeof current.className === 'string') {
          const classes = current.className.trim().split(/\s+/).slice(0, 2);
          if (classes.length && classes[0]) {
            selector += '.' + classes.join('.');
          }
        }
        
        if (current.getAttribute('name')) {
          selector += `[name="${current.getAttribute('name')}"]`;
        }
        
        parts.unshift(selector);
        current = current.parentElement;
      }
      
      return parts.join(' > ');
    },
    
    generateXPath(element) {
      if (element.id) return `//*[@id="${element.id}"]`;
      
      const parts = [];
      let current = element;
      
      while (current && current.nodeType === Node.ELEMENT_NODE) {
        let index = 1;
        let sibling = current.previousElementSibling;
        
        while (sibling) {
          if (sibling.tagName === current.tagName) index++;
          sibling = sibling.previousElementSibling;
        }
        
        const tag = current.tagName.toLowerCase();
        parts.unshift(`${tag}[${index}]`);
        current = current.parentElement;
      }
      
      return '/' + parts.join('/');
    },
    
    generateSemantic(element) {
      return {
        role: element.getAttribute('role') || this.inferRole(element),
        label: element.getAttribute('aria-label') || element.labels?.[0]?.textContent || element.name,
        text: element.textContent?.trim().slice(0, 50),
        testid: element.getAttribute('data-testid') || element.getAttribute('data-test')
      };
    },
    
    inferRole(element) {
      const tagRoleMap = {
        'button': 'button',
        'a': 'link',
        'input': 'textbox',
        'select': 'combobox',
        'textarea': 'textbox',
        'form': 'form',
        'nav': 'navigation',
        'header': 'banner',
        'footer': 'contentinfo'
      };
      return tagRoleMap[element.tagName?.toLowerCase()] || 'unknown';
    }
  };

  const ScriptGenerator = {
    generate({ actions, url, title, duration }) {
      return {
        metadata: {
          version: '1.0',
          recordedAt: new Date().toISOString(),
          url,
          title,
          duration
        },
        actions: actions.map(action => ({
          ...action,
          description: action.description
        }))
      };
    }
  };

  const ScriptParser = {
    validate(script) {
      if (!script || !script.metadata || !Array.isArray(script.actions)) {
        throw new Error('Invalid script format');
      }
      return true;
    },
    
    getActionAt(script, index) {
      return script.actions[index];
    }
  };

  const ActionExecutor = {
    async execute(script, onProgress) {
      this.validate(script);
      
      for (let i = 0; i < script.actions.length; i++) {
        const action = script.actions[i];
        
        if (onProgress) {
          onProgress(i, action);
        }
        
        await this.executeAction(action);
        
        if (action.type !== 'scroll' && action.type !== 'navigate') {
          await this.delay(100);
        }
      }
    },
    
    async executeAction(action) {
      const executor = {
        click: () => this.executeClick(action),
        input: () => this.executeInput(action),
        select: () => this.executeSelect(action),
        checkbox: () => this.executeCheckbox(action),
        scroll: () => this.executeScroll(action),
        hover: () => this.executeHover(action),
        keypress: () => this.executeKeypress(action),
        navigate: () => this.executeNavigate(action)
      };
      
      const fn = executor[action.type];
      if (!fn) throw new Error(`Unknown action type: ${action.type}`);
      
      return fn(action);
    },
    
    findElement(selector) {
      if (!selector) return null;
      
      if (selector.css) {
        try {
          return document.querySelector(selector.css);
        } catch (e) {}
      }
      
      if (selector.xpath) {
        const result = document.evaluate(selector.xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
        return result.singleNodeValue;
      }
      
      if (selector.semantic?.testid) {
        return document.querySelector(`[data-testid="${selector.semantic.testid}"]`) ||
               document.querySelector(`[data-test="${selector.semantic.testid}"]`);
      }
      
      return null;
    },
    
    async executeClick(action) {
      const element = this.findElement(action.selector);
      if (!element) throw new Error(`Element not found for click: ${action.selector?.css}`);
      element.click();
    },
    
    async executeInput(action) {
      const element = this.findElement(action.selector);
      if (!element) throw new Error(`Element not found for input: ${action.selector?.css}`);
      
      element.focus();
      element.value = action.value;
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    },
    
    async executeSelect(action) {
      const element = this.findElement(action.selector);
      if (!element) throw new Error(`Element not found for select: ${action.selector?.css}`);
      
      element.value = action.value;
      element.dispatchEvent(new Event('change', { bubbles: true }));
    },
    
    async executeCheckbox(action) {
      const element = this.findElement(action.selector);
      if (!element) throw new Error(`Element not found for checkbox: ${action.selector?.css}`);
      
      if (element.checked !== action.value) {
        element.click();
      }
    },
    
    async executeScroll(action) {
      window.scrollTo(action.value.x, action.value.y);
    },
    
    async executeHover(action) {
      const element = this.findElement(action.selector);
      if (!element) throw new Error(`Element not found for hover: ${action.selector?.css}`);
      
      element.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, cancelable: true }));
    },
    
    async executeKeypress(action) {
      const element = this.findElement(action.selector) || document.activeElement;
      element.dispatchEvent(new KeyboardEvent('keydown', { key: action.value, bubbles: true }));
    },
    
    async executeNavigate(action) {
      window.location.href = action.value;
    },
    
    delay(ms) {
      return new Promise(resolve => setTimeout(resolve, ms));
    },
    
    validate(script) {
      if (!script?.metadata?.version || !Array.isArray(script?.actions)) {
        throw new Error('Invalid script format');
      }
    }
  };

  const RecorderPanel = {
    panel: null,
    
    show() {
      if (this.panel) return;
      
      this.panel = document.createElement('div');
      this.panel.id = 'browser-recorder-panel';
      this.panel.innerHTML = `
        <style>
          #browser-recorder-panel {
            position: fixed;
            bottom: 20px;
            right: 20px;
            width: 280px;
            background: white;
            border-radius: 12px;
            box-shadow: 0 4px 20px rgba(0,0,0,0.15);
            z-index: 2147483647;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            overflow: hidden;
          }
          #browser-recorder-panel .header {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            padding: 12px 16px;
            display: flex;
            align-items: center;
            gap: 10px;
          }
          #browser-recorder-panel .recording-dot {
            width: 12px;
            height: 12px;
            background: #ff4444;
            border-radius: 50%;
            animation: pulse 1s infinite;
          }
          @keyframes pulse {
            0%, 100% { opacity: 1; transform: scale(1); }
            50% { opacity: 0.5; transform: scale(0.8); }
          }
          #browser-recorder-panel .title {
            font-weight: 600;
            font-size: 14px;
          }
          #browser-recorder-panel .status {
            padding: 16px;
            text-align: center;
          }
          #browser-recorder-panel .action-count {
            font-size: 36px;
            font-weight: 700;
            color: #333;
          }
          #browser-recorder-panel .action-label {
            font-size: 12px;
            color: #888;
            margin-top: 4px;
          }
          #browser-recorder-panel .actions {
            padding: 12px 16px;
            border-top: 1px solid #eee;
            display: flex;
            gap: 10px;
          }
          #browser-recorder-panel button {
            flex: 1;
            padding: 10px 16px;
            border: none;
            border-radius: 8px;
            font-size: 13px;
            font-weight: 500;
            cursor: pointer;
            transition: all 0.2s;
          }
          #browser-recorder-panel .btn-stop {
            background: #ff4444;
            color: white;
          }
          #browser-recorder-panel .btn-stop:hover {
            background: #cc0000;
          }
          #browser-recorder-panel .btn-preview {
            background: #f0f0f0;
            color: #333;
          }
          #browser-recorder-panel .btn-preview:hover {
            background: #e0e0e0;
          }
          #browser-recorder-panel .shortcut {
            padding: 8px 16px;
            background: #f8f8f8;
            font-size: 11px;
            color: #666;
            text-align: center;
          }
          #browser-recorder-panel .shortcut kbd {
            background: #eee;
            padding: 2px 6px;
            border-radius: 4px;
            font-family: monospace;
          }
        </style>
        <div class="header">
          <div class="recording-dot"></div>
          <span class="title">Browser Recorder</span>
        </div>
        <div class="status">
          <div class="action-count" id="br-action-count">0</div>
          <div class="action-label">已录制操作</div>
        </div>
        <div class="actions">
          <button class="btn-preview" id="br-preview-btn">预览脚本</button>
          <button class="btn-stop" id="br-stop-btn">停止录制</button>
        </div>
        <div class="shortcut">按 <kbd>Esc</kbd> 停止录制</div>
      `;
      
      document.body.appendChild(this.panel);
      
      this.panel.querySelector('#br-stop-btn').addEventListener('click', () => {
        const script = Recorder.stop();
        if (script) {
          ScriptEditor.show(script);
        }
      });
      
      this.panel.querySelector('#br-preview-btn').addEventListener('click', () => {
        const script = Recorder.stop();
        if (script) {
          ScriptEditor.show(script);
        }
      });
    },
    
    hide() {
      if (this.panel) {
        this.panel.remove();
        this.panel = null;
      }
    },
    
    updateStatus(status) {
      const dot = this.panel?.querySelector('.recording-dot');
      if (dot) {
        dot.style.background = status === 'recording' ? '#ff4444' : '#44bb44';
      }
    },
    
    updateActionCount(count) {
      const counter = this.panel?.querySelector('#br-action-count');
      if (counter) {
        counter.textContent = count;
      }
    }
  };

  const ScriptEditor = {
    modal: null,
    
    show(script) {
      if (this.modal) return;
      
      this.modal = document.createElement('div');
      this.modal.id = 'browser-recorder-editor';
      
      const json = JSON.stringify(script, null, 2);
      
      this.modal.innerHTML = `
        <style>
          #browser-recorder-editor {
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background: rgba(0,0,0,0.5);
            z-index: 2147483647;
            display: flex;
            align-items: center;
            justify-content: center;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          }
          #browser-recorder-editor .modal-content {
            background: white;
            border-radius: 12px;
            width: 90%;
            max-width: 800px;
            max-height: 80vh;
            display: flex;
            flex-direction: column;
            box-shadow: 0 10px 40px rgba(0,0,0,0.2);
          }
          #browser-recorder-editor .modal-header {
            padding: 16px 20px;
            border-bottom: 1px solid #eee;
            display: flex;
            align-items: center;
            justify-content: space-between;
          }
          #browser-recorder-editor .modal-title {
            font-size: 16px;
            font-weight: 600;
          }
          #browser-recorder-editor .close-btn {
            width: 32px;
            height: 32px;
            border: none;
            background: #f0f0f0;
            border-radius: 8px;
            cursor: pointer;
            font-size: 18px;
          }
          #browser-recorder-editor .modal-body {
            flex: 1;
            overflow: auto;
            padding: 20px;
          }
          #browser-recorder-editor pre {
            background: #1e1e1e;
            color: #d4d4d4;
            padding: 16px;
            border-radius: 8px;
            overflow: auto;
            font-family: 'Monaco', 'Menlo', monospace;
            font-size: 13px;
            line-height: 1.5;
            margin: 0;
          }
          #browser-recorder-editor .modal-footer {
            padding: 16px 20px;
            border-top: 1px solid #eee;
            display: flex;
            gap: 10px;
            justify-content: flex-end;
          }
          #browser-recorder-editor button {
            padding: 10px 20px;
            border: none;
            border-radius: 8px;
            font-size: 13px;
            font-weight: 500;
            cursor: pointer;
          }
          #browser-recorder-editor .btn-copy {
            background: #667eea;
            color: white;
          }
          #browser-recorder-editor .btn-play {
            background: #48bb78;
            color: white;
          }
          #browser-recorder-editor .btn-close {
            background: #f0f0f0;
            color: #333;
          }
        </style>
        <div class="modal-content">
          <div class="modal-header">
            <span class="modal-title">录制脚本</span>
            <button class="close-btn" id="br-close-editor">&times;</button>
          </div>
          <div class="modal-body">
            <pre id="br-script-content"></pre>
          </div>
          <div class="modal-footer">
            <button class="btn-close" id="br-btn-close">关闭</button>
            <button class="btn-copy" id="br-btn-copy">复制脚本</button>
            <button class="btn-play" id="br-btn-play">回放测试</button>
          </div>
        </div>
      `;
      
      document.body.appendChild(this.modal);
      
      const pre = this.modal.querySelector('#br-script-content');
      pre.textContent = json;
      
      this.modal.querySelector('#br-close-editor').addEventListener('click', () => this.hide());
      this.modal.querySelector('#br-btn-close').addEventListener('click', () => this.hide());
      this.modal.querySelector('#br-btn-copy').addEventListener('click', async () => {
        await navigator.clipboard.writeText(json);
        alert('脚本已复制到剪贴板');
      });
      this.modal.querySelector('#br-btn-play').addEventListener('click', async () => {
        try {
          await ActionExecutor.execute(script, (index, action) => {
            console.log(`[${index + 1}/${script.actions.length}] ${action.description}`);
          });
          alert('回放完成');
        } catch (e) {
          alert(`回放失败: ${e.message}`);
        }
      });
      
      this.modal.addEventListener('click', (e) => {
        if (e.target === this.modal) this.hide();
      });
    },
    
    hide() {
      if (this.modal) {
        this.modal.remove();
        this.modal = null;
      }
    }
  };

  window.BrowserRecorder = {
    Recorder,
    ActionExecutor,
    ScriptParser,
    SelectorGenerator,
    ScriptGenerator
  };

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    switch (message.type) {
      case 'GET_STATE':
        sendResponse({
          isRecording: Recorder.isRecording,
          actionCount: Recorder.actions.length
        });
        break;

      case 'START_RECORDING':
        Recorder.start();
        sendResponse({ success: true });
        break;

      case 'STOP_RECORDING':
        const script = Recorder.stop();
        sendResponse({ success: true, script });
        break;

      case 'PLAY_SCRIPT':
        if (message.script) {
          ActionExecutor.execute(message.script, (index, action) => {
            console.log(`[${index + 1}/${message.script.actions.length}] ${action.description || action.type}`);
          }).then(() => {
            sendResponse({ success: true });
          }).catch((error) => {
            sendResponse({ success: false, error: error.message });
          });
          return true;
        }
        break;
    }
  });

  Recorder.init();
})();
