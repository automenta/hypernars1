import {afterEach, beforeEach, describe, expect, it} from '@jest/globals';
import {SimpleMemoryManager} from './SimpleMemoryManager.js';
import {Budget} from '../support/Budget.js';
import {cleanupTestNar, setupTestNar} from '../testing/testUtils.js';

describe('SimpleMemoryManager', () => {
    let nar;
    let memoryManager;
    let reviseSpy;

    beforeEach(() => {
        // We can use the default NARHyper, which uses SimpleMemoryManager
        ({nar, reviseSpy} = setupTestNar({config: {useAdvanced: false}}));
        memoryManager = nar.memoryManager;
    });

    afterEach(() => {
        cleanupTestNar();
    });

    it('should be an instance of SimpleMemoryManager', () => {
        expect(memoryManager).toBeInstanceOf(SimpleMemoryManager);
    });

    it('should allocate a default budget', () => {
        const budget = memoryManager.allocateResources({type: 'test'});
        expect(budget).toBeInstanceOf(Budget);
        expect(budget.priority).toBe(0.5);
        expect(budget.durability).toBe(0.5);
        expect(budget.quality).toBe(0.5);
    });

    it('should not throw an error when maintainMemory is called', () => {
        expect(() => memoryManager.maintainMemory()).not.toThrow();
    });

    it('should not throw an error when updateRelevance is called', () => {
        expect(() => memoryManager.updateRelevance('some_id', 'test')).not.toThrow();
    });
});
