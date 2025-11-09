// tests/ShiftLogger.test.ts
import { describe, it, expect, beforeEach } from "vitest";
import { Cl } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_WORKER_NOT_REGISTERED = 101;
const ERR_STATION_NOT_REGISTERED = 102;
const ERR_SHIFT_NOT_FOUND = 103;
const ERR_ALREADY_IN_SHIFT = 104;
const ERR_NOT_IN_SHIFT = 105;
const ERR_INVALID_END_TIME = 107;
const ERR_SHIFT_TOO_LONG = 108;
const ERR_OVERLAP = 109;
const ERR_TASK_NOT_ASSIGNED = 110;
const ERR_TASK_ALREADY_COMPLETED = 111;
const ERR_EMERGENCY_LOCK = 114;

interface Shift {
  worker: string;
  stationId: bigint;
  startTime: bigint;
  endTime: bigint | null;
  locationHash: Uint8Array;
  tasks: bigint[];
  completedTasks: bigint[];
}

class ShiftLoggerMock {
  state = {
    nextShiftId: 0n,
    admin: "ST1ADMIN",
    workers: new Set<string>(),
    stations: new Set<bigint>(),
    shifts: new Map<bigint, Shift>(),
    activeShifts: new Map<string, bigint>(),
    shiftTasks: new Map<bigint, bigint[]>(),
    taskCompletions: new Map<string, boolean>(),
    emergencyLock: false,
  };
  blockHeight = 1000n;
  caller = "ST1ADMIN";

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextShiftId: 0n,
      admin: "ST1ADMIN",
      workers: new Set(),
      stations: new Set(),
      shifts: new Map(),
      activeShifts: new Map(),
      shiftTasks: new Map(),
      taskCompletions: new Map(),
      emergencyLock: false,
    };
    this.blockHeight = 1000n;
    this.caller = "ST1ADMIN";
  }

  registerWorker(worker: string): { ok: boolean; value: boolean } {
    if (this.caller !== this.state.admin) return { ok: false, value: false };
    this.state.workers.add(worker);
    return { ok: true, value: true };
  }

  registerStation(stationId: bigint): { ok: boolean; value: boolean } {
    if (this.caller !== this.state.admin) return { ok: false, value: false };
    this.state.stations.add(stationId);
    return { ok: true, value: true };
  }

  startShift(
    stationId: bigint,
    locationHash: Uint8Array
  ): { ok: boolean; value: bigint | number } {
    const worker = this.caller;
    if (!this.state.workers.has(worker))
      return { ok: false, value: ERR_WORKER_NOT_REGISTERED };
    if (!this.state.stations.has(stationId))
      return { ok: false, value: ERR_STATION_NOT_REGISTERED };
    if (this.state.activeShifts.has(worker))
      return { ok: false, value: ERR_ALREADY_IN_SHIFT };
    if (this.state.emergencyLock)
      return { ok: false, value: ERR_EMERGENCY_LOCK };

    const shiftId = this.state.nextShiftId;
    this.state.shifts.set(shiftId, {
      worker,
      stationId,
      startTime: this.blockHeight,
      endTime: null,
      locationHash,
      tasks: [],
      completedTasks: [],
    });
    this.state.activeShifts.set(worker, shiftId);
    this.state.nextShiftId++;
    return { ok: true, value: shiftId };
  }

  endShift(): { ok: boolean; value: boolean | number } {
    const worker = this.caller;
    const shiftId = this.state.activeShifts.get(worker);
    if (!shiftId) return { ok: false, value: ERR_NOT_IN_SHIFT };
    const shift = this.state.shifts.get(shiftId);
    if (!shift) return { ok: false, value: ERR_SHIFT_NOT_FOUND };
    if (this.blockHeight <= shift.startTime)
      return { ok: false, value: ERR_INVALID_END_TIME };
    if (this.blockHeight - shift.startTime > 86400n)
      return { ok: false, value: ERR_SHIFT_TOO_LONG };

    this.state.shifts.set(shiftId, { ...shift, endTime: this.blockHeight });
    this.state.activeShifts.delete(worker);
    return { ok: true, value: true };
  }

  assignTasksToShift(
    shiftId: bigint,
    taskIds: bigint[]
  ): { ok: boolean; value: boolean } {
    if (this.caller !== this.state.admin) return { ok: false, value: false };
    const shift = this.state.shifts.get(shiftId);
    if (!shift || shift.endTime !== null) return { ok: false, value: false };
    this.state.shiftTasks.set(shiftId, taskIds);
    this.state.shifts.set(shiftId, { ...shift, tasks: taskIds });
    return { ok: true, value: true };
  }

  completeTask(
    shiftId: bigint,
    taskId: bigint
  ): { ok: boolean; value: boolean | number } {
    const worker = this.caller;
    const activeShiftId = this.state.activeShifts.get(worker);
    if (!activeShiftId || activeShiftId !== shiftId)
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    const shift = this.state.shifts.get(shiftId);
    if (!shift?.tasks.includes(taskId))
      return { ok: false, value: ERR_TASK_NOT_ASSIGNED };
    const key = `${shiftId}-${taskId}`;
    if (this.state.taskCompletions.get(key))
      return { ok: false, value: ERR_TASK_ALREADY_COMPLETED };

    this.state.taskCompletions.set(key, true);
    shift.completedTasks.push(taskId);
    return { ok: true, value: true };
  }

  emergencyLock(): { ok: boolean; value: boolean } {
    if (this.caller !== this.state.admin) return { ok: false, value: false };
    this.state.emergencyLock = true;
    return { ok: true, value: true };
  }
}

describe("ShiftLogger", () => {
  let contract: ShiftLoggerMock;

  beforeEach(() => {
    contract = new ShiftLoggerMock();
    contract.reset();
  });

  it("registers worker successfully", () => {
    const result = contract.registerWorker("ST1WORKER");
    expect(result.ok).toBe(true);
    expect(contract.state.workers.has("ST1WORKER")).toBe(true);
  });

  it("rejects non-admin worker registration", () => {
    contract.caller = "ST2HACKER";
    const result = contract.registerWorker("ST1WORKER");
    expect(result.ok).toBe(false);
  });

  it("starts shift successfully", () => {
    contract.registerWorker("ST1WORKER");
    contract.registerStation(1n);
    contract.caller = "ST1WORKER";
    const result = contract.startShift(1n, new Uint8Array(32));
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0n);
    expect(contract.state.activeShifts.get("ST1WORKER")).toBe(0n);
  });

  it("prevents starting shift without registration", () => {
    contract.registerStation(1n);
    contract.caller = "ST1UNREGISTERED";
    const result = contract.startShift(1n, new Uint8Array(32));
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_WORKER_NOT_REGISTERED);
  });

  it("prevents double shift start", () => {
    contract.registerWorker("ST1WORKER");
    contract.registerStation(1n);
    contract.caller = "ST1WORKER";
    contract.startShift(1n, new Uint8Array(32));
    const result = contract.startShift(1n, new Uint8Array(32));
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ALREADY_IN_SHIFT);
  });

  it("prevents ending non-existent shift", () => {
    contract.caller = "ST1WORKER";
    const result = contract.endShift();
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_IN_SHIFT);
  });

  it("blocks shift start during emergency lock", () => {
    contract.registerWorker("ST1WORKER");
    contract.registerStation(1n);
    contract.emergencyLock();
    contract.caller = "ST1WORKER";
    const result = contract.startShift(1n, new Uint8Array(32));
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_EMERGENCY_LOCK);
  });

  it("assigns tasks to active shift", () => {
    contract.registerWorker("ST1WORKER");
    contract.registerStation(1n);
    contract.caller = "ST1WORKER";
    contract.startShift(1n, new Uint8Array(32));
    contract.caller = "ST1ADMIN";
    const result = contract.assignTasksToShift(0n, [101n, 102n]);
    expect(result.ok).toBe(true);
    const shift = contract.state.shifts.get(0n);
    expect(shift?.tasks).toEqual([101n, 102n]);
  });

  it("rejects task completion from wrong worker", () => {
    contract.registerWorker("ST1WORKER");
    contract.registerWorker("ST2WORKER");
    contract.registerStation(1n);
    contract.caller = "ST1WORKER";
    contract.startShift(1n, new Uint8Array(32));
    contract.caller = "ST1ADMIN";
    contract.assignTasksToShift(0n, [400n]);
    contract.caller = "ST2WORKER";
    const result = contract.completeTask(0n, 400n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("admin can emergency lock system", () => {
    const result = contract.emergencyLock();
    expect(result.ok).toBe(true);
    expect(contract.state.emergencyLock).toBe(true);
  });
});
