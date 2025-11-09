;; ShiftLogger.clar
(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-WORKER-NOT-REGISTERED u101)
(define-constant ERR-STATION-NOT-REGISTERED u102)
(define-constant ERR-SHIFT-NOT-FOUND u103)
(define-constant ERR-ALREADY-IN-SHIFT u104)
(define-constant ERR-NOT-IN-SHIFT u105)
(define-constant ERR-INVALID-START-TIME u106)
(define-constant ERR-INVALID-END-TIME u107)
(define-constant ERR-SHIFT-TOO-LONG u108)
(define-constant ERR-OVERLAP u109)
(define-constant ERR-TASK-NOT-ASSIGNED u110)
(define-constant ERR-TASK-ALREADY-COMPLETED u111)
(define-constant ERR-INVALID-TASK-ID u112)
(define-constant ERR-STATION-CLOSED u113)
(define-constant ERR-EMERGENCY-LOCK u114)
(define-constant ERR-INVALID-LOCATION-HASH u115)

(define-constant MAX-SHIFT-DURATION (* u1440 u60))
(define-constant EMERGENCY-LOCK false)

(define-data-var next-shift-id uint u0)
(define-data-var admin principal tx-sender)

(define-map workers principal bool)
(define-map stations uint bool)
(define-map shifts uint {
    worker: principal,
    station-id: uint,
    start-time: uint,
    end-time: (optional uint),
    location-hash: (buff 32),
    tasks: (list 20 uint),
    completed-tasks: (list 20 uint)
})

(define-map active-shifts principal uint)
(define-map shift-tasks uint (list 20 uint))
(define-map task-completions {shift-id: uint, task-id: uint} bool)

(define-read-only (get-shift (shift-id uint))
    (map-get? shifts shift-id))

(define-read-only (get-active-shift (worker principal))
    (map-get? active-shifts worker))

(define-read-only (is-worker-registered (worker principal))
    (default-to false (map-get? workers worker)))

(define-read-only (is-station-active (station-id uint))
    (default-to false (map-get? stations station-id)))

(define-read-only (is-task-completed (shift-id uint) (task-id uint))
    (default-to false (map-get? task-completions {shift-id: shift-id, task-id: task-id})))

(define-private (validate-worker (worker principal))
    (if (is-worker-registered worker)
        (ok true)
        (err ERR-WORKER-NOT-REGISTERED)))

(define-private (validate-station (station-id uint))
    (if (is-station-active station-id)
        (ok true)
        (err ERR-STATION-NOT-REGISTERED)))

(define-private (validate-no-active-shift (worker principal))
    (match (map-get? active-shifts worker)
        shift-id (err ERR-ALREADY-IN-SHIFT)
        (ok true)))

(define-private (validate-active-shift (worker principal))
    (match (map-get? active-shifts worker)
        shift-id (ok shift-id)
        (err ERR-NOT-IN-SHIFT)))

(define-private (validate-time-future (time uint))
    (if (> time block-height)
        (ok true)
        (err ERR-INVALID-START-TIME)))

(define-private (validate-end-after-start (start uint) (end uint))
    (if (> end start)
        (ok true)
        (err ERR-INVALID-END-TIME)))

(define-private (validate-duration (start uint) (end (optional uint)))
    (match end end-time
        (if (<= (- end-time start) MAX-SHIFT-DURATION)
            (ok true)
            (err ERR-SHIFT-TOO-LONG))
        (ok true)))

(define-private (check-overlap (worker principal) (start uint) (end (optional uint)))
    (let ((active (map-get? active-shifts worker)))
        (if (is-some active)
            (err ERR-OVERLAP)
            (ok true))))

(define-public (register-worker (worker principal))
    (begin
        (asserts! (is-eq tx-sender (var-get admin)) (err ERR-NOT-AUTHORIZED))
        (map-set workers worker true)
        (ok true)))

(define-public (register-station (station-id uint))
    (begin
        (asserts! (is-eq tx-sender (var-get admin)) (err ERR-NOT-AUTHORIZED))
        (map-set stations station-id true)
        (ok true)))

(define-public (start-shift (station-id uint) (location-hash (buff 32)))
    (let ((worker tx-sender)
          (shift-id (var-get next-shift-id))
          (start-time block-height))
        (try! (validate-worker worker))
        (try! (validate-station station-id))
        (try! (validate-no-active-shift worker))
        (asserts! (not EMERGENCY-LOCK) (err ERR-EMERGENCY-LOCK))
        (map-set shifts shift-id {
            worker: worker,
            station-id: station-id,
            start-time: start-time,
            end-time: none,
            location-hash: location-hash,
            tasks: (list),
            completed-tasks: (list)
        })
        (map-set active-shifts worker shift-id)
        (var-set next-shift-id (+ shift-id u1))
        (print {event: "shift-started", shift-id: shift-id, worker: worker})
        (ok shift-id)))

(define-public (end-shift)
    (let ((worker tx-sender)
          (shift-id (unwrap! (map-get? active-shifts worker) (err ERR-NOT-IN-SHIFT)))
          (shift (unwrap! (map-get? shifts shift-id) (err ERR-SHIFT-NOT-FOUND)))
          (end-time block-height))
        (try! (validate-end-after-start (get start-time shift) end-time))
        (try! (validate-duration (get start-time shift) (some end-time)))
        (map-set shifts shift-id (merge shift {end-time: (some end-time)}))
        (map-delete active-shifts worker)
        (print {event: "shift-ended", shift-id: shift-id, duration: (- end-time (get start-time shift))})
        (ok true)))

(define-public (assign-tasks-to-shift (shift-id uint) (task-ids (list 20 uint)))
    (let ((caller tx-sender)
          (shift (unwrap! (map-get? shifts shift-id) (err ERR-SHIFT-NOT-FOUND))))
        (asserts! (is-eq (var-get admin) caller) (err ERR-NOT-AUTHORIZED))
        (asserts! (is-none (get end-time shift)) (err ERR-SHIFT-NOT-FOUND))
        (map-set shift-tasks shift-id task-ids)
        (map-set shifts shift-id (merge shift {tasks: task-ids}))
        (ok true)))

(define-public (complete-task (shift-id uint) (task-id uint))
    (let ((worker tx-sender)
          (shift (unwrap! (map-get? shifts shift-id) (err ERR-SHIFT-NOT-FOUND)))
          (active-shift-id (unwrap! (map-get? active-shifts worker) (err ERR-NOT-IN-SHIFT))))
        (asserts! (is-eq shift-id active-shift-id) (err ERR-NOT-AUTHORIZED))
        (asserts! (is-some (index-of (get tasks shift) task-id)) (err ERR-TASK-NOT-ASSIGNED))
        (asserts! (not (is-task-completed shift-id task-id)) (err ERR-TASK-ALREADY-COMPLETED))
        (map-set task-completions {shift-id: shift-id, task-id: task-id} true)
        (let ((completed (get completed-tasks shift)))
            (map-set shifts shift-id 
                (merge shift {completed-tasks: (unwrap! (as-max-len? (append completed task-id) u20) (err ERR-INVALID-TASK-ID))})))
        (print {event: "task-completed", shift-id: shift-id, task-id: task-id})
        (ok true)))

(define-public (emergency-lock)
    (begin
        (asserts! (is-eq tx-sender (var-get admin)) (err ERR-NOT-AUTHORIZED))
        (var-set EMERGENCY-LOCK true)
        (ok true)))

(define-public (get-worker-shifts (worker principal) (page uint))
    (ok (fold concat 
        (map (lambda (id) 
            (match (map-get? shifts id)
                s (if (is-eq (get worker s) worker) (some s) none)
                none))
            (range (+ (* page u50) u50)))
        (list))))

(define-public (get-station-shifts (station-id uint))
    (ok (filter (lambda (shift) 
        (match shift 
            s (is-eq (get station-id s) station-id) 
            false)) 
        (map (lambda (id) (map-get? shifts id)) (range (var-get next-shift-id))))))