// Leonida's routing, off the main thread: gtageolib's computeRoutes (the same code as api.gtadb.org/routes)
// on the pruned road network. Messages in: {type: "init", geolib} once, then {type: "route", id, request};
// out: {type: "ready"}, {type: "result", id, route}, {type: "error", id, message}, {type: "fatal", message}.
"use strict";

let geo = null;

self.addEventListener("message", async event => {
    const message = event.data;
    if (message.type === "init") {
        try {
            importScripts(message.geolib + "js/gtageolib.js?v=44");
            geo = await gtageolib.load(message.geolib + "data/", {routing: true, places: false, landmarks: false});
            geo.router.walk = geo.router.buildWalk();   // now, not on the first walking or transit route
            geo.router.walkGoals = geo.router.buildGoals(geo.router.walk);
            self.postMessage({type: "ready"});
        } catch (error) {
            self.postMessage({type: "fatal", message: String(error)});
        }
    } else if (message.type === "route") {
        try {
            const result = geo.computeRoutes(message.request);
            if (!result.routes.length) throw new Error("no route");
            self.postMessage({type: "result", id: message.id, route: result.routes[0]});
        } catch (error) {
            self.postMessage({type: "error", id: message.id, message: String(error)});
        }
    }
});
