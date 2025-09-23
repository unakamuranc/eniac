class EniacSimulator {
    constructor() {
        this.units = [];
        this.wires = [];
        this.isWiring = false;
        this.isDeleteMode = false;
        this.wiringStart = null;
        this.unitIdCounter = 0;
        this.wireIdCounter = 0;
        
        this.init();
    }
    
    init() {
        this.setupEventListeners();
        this.setupDragAndDrop();
        this.setupWiring();
    }
    
    setupEventListeners() {
        // クリアボタン
        document.getElementById('clearWires').addEventListener('click', () => {
            this.clearAllWires();
        });
        
        document.getElementById('resetUnits').addEventListener('click', () => {
            this.resetAllUnits();
        });
        
        // 配線削除モードボタン
        document.getElementById('wireDeleteMode').addEventListener('click', () => {
            this.toggleDeleteMode();
        });
        
        // ワークスペースのクリック（配線キャンセル）
        document.getElementById('workspace').addEventListener('click', (e) => {
            if (this.isWiring && e.target.id === 'workspace') {
                this.cancelWiring();
            }
        });
    }
    
    setupDragAndDrop() {
        const templates = document.querySelectorAll('.unit-template');
        
        templates.forEach(template => {
            template.addEventListener('dragstart', (e) => {
                e.dataTransfer.setData('text/plain', template.dataset.type);
            });
            
            template.addEventListener('click', (e) => {
                this.createUnitFromTemplate(template.dataset.type, {
                    x: Math.random() * 300 + 50,
                    y: Math.random() * 200 + 50
                });
            });
        });
        
        const workspace = document.getElementById('workspace');
        workspace.addEventListener('dragover', (e) => {
            e.preventDefault();
        });
        
        workspace.addEventListener('drop', (e) => {
            e.preventDefault();
            const unitType = e.dataTransfer.getData('text/plain');
            const rect = workspace.getBoundingClientRect();
            const position = {
                x: e.clientX - rect.left,
                y: e.clientY - rect.top
            };
            this.createUnitFromTemplate(unitType, position);
        });
    }
    
    createUnitFromTemplate(type, position) {
        const template = document.querySelector(`[data-type="${type}"]`);
        const unitElement = template.querySelector('.unit').cloneNode(true);
        
        const unitId = `unit_${this.unitIdCounter++}`;
        unitElement.id = unitId;
        unitElement.style.left = position.x + 'px';
        unitElement.style.top = position.y + 'px';
        unitElement.classList.add('spawning');
        
        const workspace = document.getElementById('workspace');
        workspace.appendChild(unitElement);
        
        // アニメーション完了後にクラスを削除
        setTimeout(() => {
            unitElement.classList.remove('spawning');
        }, 500);
        
        const unit = {
            id: unitId,
            type: type,
            element: unitElement,
            inputs: {},
            outputs: {},
            position: { ...position }
        };
        
        // 数値入力ユニットの場合、step属性を設定
        if (type === 'input') {
            const input = unitElement.querySelector('.unit-input');
            if (input) {
                input.setAttribute('step', '1');
            }
        }
        
        this.units.push(unit);
        this.setupUnitInteractions(unit);
        this.updateUnitCalculation(unit);
        
        return unit;
    }
    
    setupUnitInteractions(unit) {
        const element = unit.element;
        
        // ドラッグ機能
        this.makeUnitDraggable(unit);
        
        // ユニット右クリック削除機能
        element.addEventListener('contextmenu', (e) => {
            // ポートやinputフィールドでの右クリックは除外
            if (!e.target.classList.contains('port') && 
                !e.target.classList.contains('unit-input')) {
                e.preventDefault();
                e.stopPropagation();
                this.deleteUnit(unit);
            }
        });
        
        // 入力フィールドの変更監視
        const input = element.querySelector('.unit-input');
        if (input) {
            input.addEventListener('input', () => {
                this.propagateUpdates(unit);
            });
        }
        
        // ポートのクリックイベント
        const ports = element.querySelectorAll('.port');
        ports.forEach(port => {
            port.addEventListener('click', (e) => {
                e.stopPropagation();
                this.handlePortClick(unit, port);
            });
            
            // 右クリックで配線削除
            port.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.deleteWireFromPort(unit, port);
            });
        });
    }
    
    makeUnitDraggable(unit) {
        const element = unit.element;
        let isDragging = false;
        let startX, startY, initialLeft, initialTop;
        
        element.addEventListener('mousedown', (e) => {
            if (e.target.classList.contains('port') || e.target.classList.contains('unit-input')) {
                return;
            }
            
            isDragging = true;
            element.classList.add('dragging');
            
            startX = e.clientX;
            startY = e.clientY;
            initialLeft = parseInt(element.style.left) || 0;
            initialTop = parseInt(element.style.top) || 0;
            
            e.preventDefault();
        });
        
        document.addEventListener('mousemove', (e) => {
            if (!isDragging) return;
            
            const deltaX = e.clientX - startX;
            const deltaY = e.clientY - startY;
            
            const newLeft = Math.max(0, initialLeft + deltaX);
            const newTop = Math.max(0, initialTop + deltaY);
            
            element.style.left = newLeft + 'px';
            element.style.top = newTop + 'px';
            
            unit.position.x = newLeft;
            unit.position.y = newTop;
            
            this.updateWirePositions();
        });
        
        document.addEventListener('mouseup', () => {
            if (isDragging) {
                isDragging = false;
                element.classList.remove('dragging');
            }
        });
    }
    
    setupWiring() {
        document.addEventListener('mousemove', (e) => {
            if (this.isWiring) {
                this.updateTempWire(e);
            }
        });
    }
    
    handlePortClick(unit, port) {
        if (this.isDeleteMode) {
            // 削除モードの場合、接続されている配線を削除
            this.deleteWireFromPort(unit, port);
            return;
        }
        
        if (!this.isWiring) {
            // 配線開始
            if (port.classList.contains('output-port')) {
                this.startWiring(unit, port);
            }
        } else {
            // 配線終了
            if (port.classList.contains('input-port')) {
                this.endWiring(unit, port);
            } else {
                this.cancelWiring();
            }
        }
    }
    
    startWiring(unit, port) {
        this.isWiring = true;
        this.wiringStart = { unit, port };
        
        const tempWire = document.getElementById('tempWire');
        tempWire.style.display = 'block';
        
        unit.element.classList.add('active');
    }
    
    updateTempWire(e) {
        if (!this.isWiring || !this.wiringStart) return;
        
        const startPort = this.wiringStart.port;
        const startRect = startPort.getBoundingClientRect();
        const workspaceRect = document.getElementById('workspace').getBoundingClientRect();
        
        const startX = startRect.left + startRect.width / 2 - workspaceRect.left;
        const startY = startRect.top + startRect.height / 2 - workspaceRect.top;
        const endX = e.clientX - workspaceRect.left;
        const endY = e.clientY - workspaceRect.top;
        
        const tempLine = document.getElementById('tempLine');
        tempLine.setAttribute('x1', startX);
        tempLine.setAttribute('y1', startY);
        tempLine.setAttribute('x2', endX);
        tempLine.setAttribute('y2', endY);
    }
    
    endWiring(endUnit, endPort) {
        if (!this.isWiring || !this.wiringStart) return;
        
        const startUnit = this.wiringStart.unit;
        const startPort = this.wiringStart.port;
        
        // 同じユニット内の接続は禁止
        if (startUnit.id === endUnit.id) {
            this.cancelWiring();
            return;
        }
        
        // 既存の接続をチェック
        const inputPortId = endPort.dataset.port;
        if (endUnit.inputs[inputPortId]) {
            // 既存の配線を削除
            this.removeWire(endUnit.inputs[inputPortId].wireId);
        }
        
        this.createWire(startUnit, startPort, endUnit, endPort);
        this.cancelWiring();
        this.propagateUpdates(startUnit);
    }
    
    createWire(startUnit, startPort, endUnit, endPort) {
        const wireId = `wire_${this.wireIdCounter++}`;
        
        const wire = {
            id: wireId,
            startUnit,
            startPort,
            endUnit,
            endPort,
            element: null
        };
        
        // SVG線要素を作成
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        line.classList.add('wire');
        line.setAttribute('id', wireId);
        line.addEventListener('click', () => {
            if (this.isDeleteMode) {
                // 削除モードの場合は確認なしで削除
                this.removeWire(wireId);
                this.propagateUpdates(startUnit);
            } else {
                // 通常モードの場合は確認
                if (confirm('この配線を削除しますか？')) {
                    this.removeWire(wireId);
                    this.propagateUpdates(startUnit);
                }
            }
        });
        
        // 右クリックで即座に削除
        line.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            this.removeWire(wireId);
            this.propagateUpdates(startUnit);
        });
        
        wire.element = line;
        document.getElementById('wireLayer').appendChild(line);
        
        // 接続情報を更新
        const outputPortId = startPort.dataset.port;
        const inputPortId = endPort.dataset.port;
        
        if (!startUnit.outputs[outputPortId]) {
            startUnit.outputs[outputPortId] = [];
        }
        startUnit.outputs[outputPortId].push({ unit: endUnit, port: inputPortId, wireId });
        
        endUnit.inputs[inputPortId] = { unit: startUnit, port: outputPortId, wireId };
        
        // ポートの見た目を更新
        startPort.classList.add('connected');
        endPort.classList.add('connected');
        
        this.wires.push(wire);
        this.updateWirePosition(wire);
        
        return wire;
    }
    
    removeWire(wireId) {
        const wireIndex = this.wires.findIndex(w => w.id === wireId);
        if (wireIndex === -1) return;
        
        const wire = this.wires[wireIndex];
        
        // SVG要素を削除
        wire.element.remove();
        
        // 接続情報をクリア
        const startUnit = wire.startUnit;
        const endUnit = wire.endUnit;
        const outputPortId = wire.startPort.dataset.port;
        const inputPortId = wire.endPort.dataset.port;
        
        if (startUnit.outputs[outputPortId]) {
            startUnit.outputs[outputPortId] = startUnit.outputs[outputPortId].filter(
                conn => conn.wireId !== wireId
            );
            if (startUnit.outputs[outputPortId].length === 0) {
                wire.startPort.classList.remove('connected');
            }
        }
        
        delete endUnit.inputs[inputPortId];
        wire.endPort.classList.remove('connected');
        
        this.wires.splice(wireIndex, 1);
    }
    
    cancelWiring() {
        this.isWiring = false;
        this.wiringStart = null;
        
        document.getElementById('tempWire').style.display = 'none';
        
        // すべてのユニットからactiveクラスを削除
        this.units.forEach(unit => {
            unit.element.classList.remove('active');
        });
    }
    
    toggleDeleteMode() {
        this.isDeleteMode = !this.isDeleteMode;
        const button = document.getElementById('wireDeleteMode');
        const workspace = document.getElementById('workspace');
        
        if (this.isDeleteMode) {
            button.classList.add('active');
            button.textContent = '削除モード終了';
            workspace.classList.add('delete-mode');
            
            // 配線モードを無効化
            if (this.isWiring) {
                this.cancelWiring();
            }
        } else {
            button.classList.remove('active');
            button.textContent = '配線削除モード';
            workspace.classList.remove('delete-mode');
        }
    }
    
    deleteWireFromPort(unit, port) {
        const portId = port.dataset.port;
        
        if (port.classList.contains('input-port')) {
            // 入力ポートの場合
            const connection = unit.inputs[portId];
            if (connection) {
                this.removeWire(connection.wireId);
                this.propagateUpdates(connection.unit);
            }
        } else if (port.classList.contains('output-port')) {
            // 出力ポートの場合、接続されているすべての配線を削除
            const connections = unit.outputs[portId];
            if (connections && connections.length > 0) {
                // 配列をコピーしてから削除（削除中に配列が変更されるため）
                const wiresData = [...connections];
                wiresData.forEach(conn => {
                    this.removeWire(conn.wireId);
                });
                this.propagateUpdates(unit);
            }
        }
    }
    
    deleteUnit(unit) {
        // 確認ダイアログ
        if (!confirm(`${unit.element.querySelector('.unit-header').textContent}を削除しますか？`)) {
            return;
        }
        
        // このユニットに接続されているすべての配線を削除
        this.deleteAllWiresFromUnit(unit);
        
        // DOM要素を削除
        unit.element.remove();
        
        // units配列から削除
        const unitIndex = this.units.findIndex(u => u.id === unit.id);
        if (unitIndex !== -1) {
            this.units.splice(unitIndex, 1);
        }
        
        // 残りのユニットの計算を更新
        this.updateCalculations();
    }
    
    deleteAllWiresFromUnit(unit) {
        // このユニットに関連するすべての配線を収集
        const wiresToDelete = [];
        
        this.wires.forEach(wire => {
            if (wire.startUnit.id === unit.id || wire.endUnit.id === unit.id) {
                wiresToDelete.push(wire.id);
            }
        });
        
        // 配線を削除
        wiresToDelete.forEach(wireId => {
            this.removeWire(wireId);
        });
    }
    
    updateWirePositions() {
        this.wires.forEach(wire => {
            this.updateWirePosition(wire);
        });
    }
    
    updateWirePosition(wire) {
        const startRect = wire.startPort.getBoundingClientRect();
        const endRect = wire.endPort.getBoundingClientRect();
        const workspaceRect = document.getElementById('workspace').getBoundingClientRect();
        
        const startX = startRect.left + startRect.width / 2 - workspaceRect.left;
        const startY = startRect.top + startRect.height / 2 - workspaceRect.top;
        const endX = endRect.left + endRect.width / 2 - workspaceRect.left;
        const endY = endRect.top + endRect.height / 2 - workspaceRect.top;
        
        // ベジェ曲線で滑らかな配線を描画
        const midX1 = startX + (endX - startX) * 0.6;
        const midX2 = endX - (endX - startX) * 0.6;
        
        const path = `M ${startX} ${startY} C ${midX1} ${startY} ${midX2} ${endY} ${endX} ${endY}`;
        wire.element.setAttribute('d', path);
    }
    
    updateCalculations() {
        // すべてのユニットの計算を更新
        this.units.forEach(unit => {
            this.updateUnitCalculation(unit);
        });
        
        // 配線の視覚的フィードバック
        this.updateWireVisualization();
    }
    
    // 特定のユニットから開始して連鎖的に更新する
    propagateUpdates(startUnit) {
        const visited = new Set();
        const queue = [startUnit];
        
        while (queue.length > 0) {
            const unit = queue.shift();
            
            if (visited.has(unit.id)) {
                continue;
            }
            
            visited.add(unit.id);
            
            // このユニットの計算を更新
            this.updateUnitCalculation(unit);
            
            // このユニットの出力に接続されているユニットをキューに追加
            const connectedUnits = this.getConnectedOutputUnits(unit);
            connectedUnits.forEach(connectedUnit => {
                if (!visited.has(connectedUnit.id)) {
                    queue.push(connectedUnit);
                }
            });
        }
        
        // 配線の視覚的フィードバック
        this.updateWireVisualization();
    }
    
    // 指定されたユニットの出力に接続されているユニットを取得
    getConnectedOutputUnits(unit) {
        const connectedUnits = [];
        
        this.wires.forEach(wire => {
            if (wire.startUnit.id === unit.id) {
                connectedUnits.push(wire.endUnit);
            }
        });
        
        return connectedUnits;
    }
    
    updateUnitCalculation(unit) {
        switch (unit.type) {
            case 'input':
                this.updateInputUnit(unit);
                break;
            case 'adder':
                this.updateAdderUnit(unit);
                break;
            case 'multiplier':
                this.updateMultiplierUnit(unit);
                break;
            case 'subtractor':
                this.updateSubtractorUnit(unit);
                break;
            case 'divider':
                this.updateDividerUnit(unit);
                break;
            case 'display':
                this.updateDisplayUnit(unit);
                break;
        }
    }
    
    updateInputUnit(unit) {
        const input = unit.element.querySelector('.unit-input');
        unit.value = parseInt(input.value) || 0;
    }
    
    updateAdderUnit(unit) {
        const input1 = this.getInputValue(unit, 'input1');
        const input2 = this.getInputValue(unit, 'input2');
        unit.value = input1 + input2;
    }
    
    updateMultiplierUnit(unit) {
        const input1 = this.getInputValue(unit, 'input1');
        const input2 = this.getInputValue(unit, 'input2');
        unit.value = input1 * input2;
    }
    
    updateSubtractorUnit(unit) {
        const input1 = this.getInputValue(unit, 'input1');
        const input2 = this.getInputValue(unit, 'input2');
        unit.value = input1 - input2;
    }
    
    updateDividerUnit(unit) {
        const input1 = this.getInputValue(unit, 'input1');
        const input2 = this.getInputValue(unit, 'input2');
        // ゼロ除算対策
        if (input2 === 0) {
            unit.value = 0; // または NaN や Infinity の代わりに 0 を返す
        } else {
            unit.value = Math.round(input1 / input2); // 整数結果にする
        }
    }
    
    updateDisplayUnit(unit) {
        const inputValue = this.getInputValue(unit, 'input');
        const display = unit.element.querySelector('.display-value');
        display.textContent = Math.round(inputValue);
        unit.value = inputValue;
    }
    
    getInputValue(unit, portId) {
        const connection = unit.inputs[portId];
        if (connection) {
            const sourceUnit = connection.unit;
            return sourceUnit.value || 0;
        }
        return 0;
    }
    
    updateWireVisualization() {
        this.wires.forEach(wire => {
            const sourceValue = wire.startUnit.value;
            if (sourceValue !== undefined && sourceValue !== 0) {
                wire.element.classList.add('active');
            } else {
                wire.element.classList.remove('active');
            }
        });
    }
    
    clearAllWires() {
        while (this.wires.length > 0) {
            this.removeWire(this.wires[0].id);
        }
        this.updateCalculations();
    }
    
    resetAllUnits() {
        this.clearAllWires();
        
        this.units.forEach(unit => {
            unit.element.remove();
        });
        
        this.units = [];
        this.unitIdCounter = 0;
        this.wireIdCounter = 0;
    }
}

// アプリケーション初期化
document.addEventListener('DOMContentLoaded', () => {
    const simulator = new EniacSimulator();
});
