var gtadb = window.gtadb || {}
window.gtadb = gtadb

gtadb.API = function(options) {
    if (!(this instanceof gtadb.API)) {
        return new gtadb.API(options)
    }
    let that = this
    let self = {
        defaults: {
            url: "api"
        },
        options: options
    }
    self.options = {...self.defaults, ...self.options}
    that.getUser = function() {
        return self.sendRequest({
            action: "get_user"
        }).then(function(ret) {
            return [ret.username, ret.session_id, ret.profile_color]
        })
    }
    that.createAccount = function(inviteCode, username, password, repeatPassword) {
        return self.sendRequest({
            action: "create_account",
            invite_code: inviteCode,
            username: username,
            password: password,
            repeat_password: repeatPassword
        }).then(function(ret) {
            return [ret.username, ret.session_id, ret.profile_color]
        })
    }
    that.login = function(username, password) {
        return self.sendRequest({
            action: "login",
            username: username,
            password: password
        }).then(function(ret) {
            return [ret.username, ret.session_id, ret.profile_color]
        })
    }
    that.changePassword = function(username, oldPassword, newPassword, repeatNewPassword) {
        return self.sendRequest({
            action: "change_password",
            username: username,
            old_password: oldPassword,
            new_password: newPassword,
            repeat_new_password: repeatNewPassword,
        })
    }
    that.logout = function() {
        return self.sendRequest({
            action: "logout"
        })
    }
    that.getLandmarks = function(since) {
        return self.sendRequest({
            action: "get_landmarks",
            since: since
        })
    }
    that.addLandmark = function(game, igCoordinates) {
        return self.sendRequest({
            action: "add_landmark",
            game: game,
            key: "ig_coordinates",
            value: igCoordinates
        })
    }
    that.editLandmark = function(game, id, key, value) {
        return self.sendRequest({
            action: "edit_landmark",
            game: game,
            id: id,
            key: key,
            value: value
        })
    }
    that.removeLandmark = function(game, id) {
        return self.sendRequest({
            action: "remove_landmark",
            game: game,
            id: id,
        })
    }
    self.sendRequest = function(data) {
        if ("game" in data) {
            data.game = data.game.toString()
        }
        const isFile = data.value instanceof File
        if (isFile) {
            const form = new FormData()
            form.append("action", data.action)
            form.append("game", data.game)
            form.append("id", data.id)
            form.append("key", data.key)
            form.append("value", data.value)
            data = form
        } else {
            data = JSON.stringify(data)
        }
        let requestData = {
            method: "POST",
            body: data,
            credentials: "include"
        }
        if (!isFile) {
            requestData.headers = {"Content-Type": "application/json"}
        }
        return fetch(self.options.url, requestData).then(function(req) {
            if (!req.ok) {
                throw new Error(req.status)
            }
            return req.json()
        }).then(function(ret) {
            if (ret.status == "error") {
                throw new Error(ret.message)
            }
            return ret
        })
    }
    return that
}

gtadb.Map = function() {

    if (!(this instanceof gtadb.Map)) {
        return new gtadb.Map()
    }
    
    // Settings ////////////////////////////////////////////////////////////////////////////////////

    let that = this
    let self = {
        v: null,
        vs: [4, 5, 6],
        gameColors: { // FIXME: move into class
            4: "rgb(192, 64, 64)",
            5: "rgb(64, 192, 64)",
            6: "rgb(64, 64, 192)"
        },
        mapMode: "gta",
        mapModes: ["gta", "googlemaps"],
        dimension: "2d",
        dimensions: ["2d", "3d"],
        minX: -16000,
        maxX: 16000,
        minY: -16000,
        maxY: 16000,
        minZ: 0,
        maxZ: 9,
        x: null,
        y: null,
        z: null,
        l: null,
        targetX: 0,
        targetY: 0,
        targetZ: 0,
        isAnimating: false,
        isInitializing: true,
        landmarks: [],
        landmarksById: {},
        landmarksIndexById: {},
        currentLandmarks: [],
        currentLandmarksIndexById: {},
        clipboard: null,
        landmarkEditQueue: Promise.resolve(),
        pendingMetadataPaste: null,
        gameOptions: {
            4: "GTA IV",
            5: "GTA V",
            6: "GTA VI"
        },
        dimensionOptions: {
            "2d": "2D",
            "3d": "3D"
        },
        mapOptions: {
            "gta": "Game Map",
            "googlemaps": "Google Maps"
        },
        find: "",
        filter: "all",
        filterOptions: {
            "all": "all",
            "igNameConfirmed": "IG name confirmed",
            "igNameUnconfirmed": "IG name unconfirmed",
            "igNameUnknown": "IG name unknown",
            "igAddressConfirmed": "IG address confirmed",
            "igAddressUnknown": "IG address unknown",
            "igLatLngConfirmed": "IG latlng confirmed",
            "igLatLngUnconfirmed": "IG latlng unconfirmed",
            "igLatLngUnknown": "IG latlng unknown",
            "igWithNewPhoto": "with new IG photo",
            "igWithoutNewPhoto": "without new IG photo",
            "igWithPhoto": "with IG photo",
            "igWithoutPhoto": "without IG photo",
            "igClassified": "IG classified",
            "igUnclassified": "IG unclassified",
            "rlLandmarkConfirmed": "RL landmark confirmed",
            "rlLandmarkUnconfirmed": "RL landmark unconfirmed",
            "rlLandmarkUnknown": "RL landmark unknown",
            "rlLatLngMissing": "RL latlng missing",
            "rlWithPhoto": "with RL photo",
            "rlWithoutPhoto": "without RL photo",
        },
        sort: "igAddress",
        sortOptions: {
            igName: "in-game name",
            igAddress: "in-game address",
            igLatitude: "in-game latitude",
            igLongitude: "in-game longitude",
            rlName: "real-life name",
            rlAddress: "real-life address",
            rlLatitude: "real-life latitude",
            rlLongitude: "real-life longitude",
            tags: "tags",
            id: "id",
            edited: "last edited"
        },
        landmarkTypes: [
            "agriculture",
            "construction",
            "government",
            "hotel",
            "industrial",
            "landmark",
            "leisure",
            "mixed",
            "natural",
            "office",
            "other",
            "public",
            "residential",
            "restaurant",
            "retail",
            "transportation",
            "utilities"
        ],
        ui: true,
        themes: [
            "light",
            "dark",
            "michael",
            "amanda",
            "jimmy",
            "tracey",
            "trevor"
        ],
        colorSchemes: [
            "rgb",
            "grayscale"
        ],
        markerStyles: [
            "circle",
            "pin"
        ],
        markers: {},
        focus: "map",
        api: gtadb.API("api"),
        username: "",
        sessionId: "",
        defaults: {
            v: 6,
            gta4: {
                x: 0,
                y: 0,
                z: 1,
                l: null,
                find: "",
                filter: "all",
                sort: "igAddress",
                tileSet: "original",
                tileSets: [
                    "original",
                    "elevation",
                ]
            },
            gta5: {
                x: -4000,
                y: 2000,
                z: 1,
                l: null,
                find: "",
                filter: "all",
                sort: "igAddress",
                tileSet: "satellite",
                tileSets: [
                    "satellite",
                    "hybrid",
                    "terrain",
                    "roadmap",
                    "radar",
                ]
            },
            gta6: {
                x: -4000,
                y: 2000,
                z: 1,
                l: null,
                find: "",
                filter: "all",
                sort: "igAddress",
                tileSet: "day",
                tileSets: [
                    "dupzor,51",
                    "yanis,15",
                    "yanis,18",
                    "day",
                    "satellite,1",
                    "gtadb,1",
                ]
            },
            googlemaps: {
                lat: 27,
                lng: -81,
                zoom: 8,
                mapType: "satellite",
                mapTypes: [
                    "satellite",
                    "hybrid",
                    "terrain",
                    "roadmap"
                ],
            },
            mapMode: "gta",
            dimension: "2d",
            profileColor: "3f7703",
            theme: "light",
            colorScheme: "rgb",
            markerStyle: "pin",
            tileOverlays: 0
        },
    }
    Object.entries(self.defaults).forEach(function([key, value]) {
        self[key] = value
    })

    // Init ////////////////////////////////////////////////////////////////////////////////////////

    self.init = function() {

        self.getUserSettings()
        const hashVersion = {"IV": 4, "V": 5, "VI": 6}[window.location.hash.slice(1).split(",")[0]]
        if (hashVersion && hashVersion != self.v) {
            self.v = hashVersion
            Object.entries(self["gta" + self.v]).forEach(function([key, value]) {
                self[key] = value
            })
            self.targetX = self.x
            self.targetY = self.y
            self.targetZ = self.z
        }

        self.maps = gtadb.Maps({
            focused: true,
            googlemaps: self.googlemaps,
            gta4: self.gta4,
            gta5: self.gta5,
            gta6: self.gta6,
            mapMode: self.mapMode,
            dimension: self.dimension,
            maxZ: self.maxZ,
            parentElement: document.body,
            selected: self.l,
            tileOverlays: self.tileOverlays,
            v: self.v,
            x: self.targetX,
            y: self.targetY,
            z: self.targetZ,
        })
        self.maps.addEventListener("select", function(e) {
            if (!e.detail || !("id" in e.detail)) {
                return
            }
            self.selectLandmark(e.detail.id)
        })
        self.maps.addEventListener("edit", function(e) {
            self.editLandmark(e.detail.id, "ig_coordinates", e.detail.igCoordinates)
        })
        self.maps.addEventListener("mapchange", function(e) {
            const mapState = self.maps.get()
            self.isAnimating = mapState.isAnimating
            self.x = mapState.x
            self.y = mapState.y
            self.z = mapState.z
            self.targetX = mapState.targetX
            self.targetY = mapState.targetY
            self.targetZ = mapState.targetZ
        })
        self.maps.addEventListener("mapchangeend", function() {
            const mapState = self.maps.get()
            self.isAnimating = mapState.isAnimating
            self.x = mapState.x
            self.y = mapState.y
            self.z = mapState.z
            self.targetX = mapState.targetX
            self.targetY = mapState.targetY
            self.targetZ = mapState.targetZ
            self.googlemaps = {...mapState.googlemaps}
            if (self.isInitializing) {
                return
            }
            if (self.mapMode == "googlemaps") {
                self.setUserSettings()
            } else {
                self.setHash()
            }
        })
        self.maps.addEventListener("mapmodechange", function(e) {
            self.mapMode = e.detail.mapMode
            self.setUserSettings()
            self.updateDimensionButton()
            self.updateModeButton()
            self.updateAddItemButton()
        })
        self.maps.element.addEventListener("mousedown", function() {
            if (self.focus != "dialog") {
                self.setFocus("map")
            }
        })
        self.maps.addEventListener("mapmousemove", function(e) {
            self.coordinates = [e.detail.x, e.detail.y, e.detail.z]
            self.coordinatesVersion = e.detail.v
            self.plusCode = e.detail.plusCode
            self.updateCoordinatesElement()
        })
        self.maps.addEventListener("elevationchange", function(e) {
            if (e.detail.v !== self.v) {
                return
            }
            if (self.coordinatesVersion === self.v && self.coordinates?.[2] === false) {
                self.coordinates[2] = self.maps.getElevation(self.coordinates[0], self.coordinates[1])
                self.updateCoordinatesElement()
            }
            if (self.landmarksById[self.l]?.igCoordinates) {
                self.renderItem()
            }
        })
        self.maps.element.addEventListener("wheel", function() {
            if (self.focus != "dialog") {
                self.setFocus("map")
            }
        }, {passive: true})

        document.addEventListener("keydown", self.onKeydown)
        document.addEventListener("keyup", self.onKeyup)
        window.addEventListener("hashchange", self.onHashchange)
        self.api.getUser().then(function([username, sessionId, profileColor]) {
            if (username) {
                self.onLogin(username, sessionId, profileColor)
            } else {
                self.onLogout()
            }
        }).catch(function(error) {
            console.log(error)
        }).finally(function() {
            const urls = self.vs.map(function(v) {
                return `data/${v}/landmarks.json`
            })
            self.loadJSON(urls).then(function(landmarks) {
                self.landmarksData = {}
                self.vs.map(function(v, i) {
                    self.landmarksData[v] = landmarks[i]
                })
                self.setTheme()
                self.initUI(self.landmarksData[self.v])
                self.maps.set({
                    colorScheme: self.colorScheme,
                    markerStyle: self.markerStyle,
                    currentLandmarks: self.currentLandmarks,
                    focused: self.focus == "map",
                    googlemaps: self.googlemaps,
                    gta5: self.gta5,
                    gta6: self.gta6,
                    landmarks: self.landmarks,
                    mapMode: self.mapMode,
                    selected: self.l,
                    tileOverlays: self.tileOverlays,
                    tileSet: self.tileSet,
                    v: self.v,
                    x: self.targetX,
                    y: self.targetY,
                    z: self.targetZ,
                })
                self.setMapMode(self.mapMode)
                self.onHashchange()
                self.isInitializing = false
            })
        })
        
        return that

    }

    self.initMarkers = function() {
        self.maps.set({
            landmarks: self.landmarks,
            currentLandmarks: self.currentLandmarks,
            selected: self.l,
        })
    }

    self.initUI = function(landmarks) {

        self.parseLandmarks(landmarks) // populates self.landmarks / ...ById / current...
        self.initMarkers()

        self.uiIcon = document.createElement("div")
        self.uiIcon.classList.add("icon")
        self.uiIcon.id = "uiIcon"
        self.uiIcon.innerText = "UI"
        self.uiIcon.title = "H"
        self.uiIcon.addEventListener("click", function() {
            self.toggleUI()
        })
        self.maps.element.appendChild(self.uiIcon)

        self.streetviewIcon = document.createElement("div")
        self.streetviewIcon.classList.add("icon")
        self.streetviewIcon.id = "streetviewIcon"
        self.streetviewIcon.innerText = "X"
        self.streetviewIcon.title = "ESC"
        self.streetviewIcon.addEventListener("click", function() {
            self.maps.exitStreetView()
        })
        self.maps.element.appendChild(self.streetviewIcon)

        self.listPanel = document.createElement("div")
        self.listPanel.className = "mapPanel"
        self.listPanel.id = "listPanel"
        self.listPanel.addEventListener("mousedown", function(e) {
            setTimeout(function() { // allow for blur
                self.setFocus("list")
                const element = e.target.closest(".item")
                if (element) {
                    const id = element.id.replace("item_", "")
                    if (e.metaKey && element.classList.contains("selected")) {
                        self.selectLandmark(null)
                    } else {
                        self.selectLandmark(id, true)
                        self.panGooglemaps(id)
                    }
                }
            })
        })
        self.maps.element.appendChild(self.listPanel)

        // Title Bar

        self.titleElement = document.createElement("div")
        self.titleElement.id = "titleElement"

        self.siteIcon = document.createElement("div")
        self.siteIcon.classList.add("icon")
        self.siteIcon.id = "siteIcon"
        self.siteIcon.innerText = "gtadb"
        self.siteIcon.title = "GTADB.ORG"
        self.siteIcon.style.backgroundColor = "rgb(" + [0, 1, 2].map(function() {
            return Math.floor(Math.random() * 192)
        }).join(", ") + ")"
        self.siteIcon.addEventListener("click", function() {
            window.location.href = "https://gtadb.org"
        })
        self.titleElement.appendChild(self.siteIcon)
        
        self.userIcon = document.createElement("div")
        self.userIcon.classList.add("icon")
        self.userIcon.classList.add("auth")
        self.userIcon.id = "userIcon"
        self.userIcon.title = `USER: ${self.username}`
        self.userIcon.style.backgroundColor = "#" + self.profileColor
        self.userIcon.addEventListener("click", function() {
            self.settingsPanel.set({selected: 3})
            self.settingsDialog.open()
            self.setFocus("dialog")
        })
        self.titleElement.appendChild(self.userIcon)

        self.aboutButton = gtadb.Button({
            click: function() {
                self.aboutDialog.open()
                self.setFocus("dialog")
            },
            text: "ABOUT",
            tooltip: "."
        })

        self.settingsButton = gtadb.Button({
            click: function() {
                self.settingsDialog.open()
                self.setFocus("dialog")
            },
            text: "SETTINGS",
            tooltip: ","
        })
       
        self.titleBar = gtadb.Bar({
            buttons: [self.aboutButton, self.settingsButton],
            element: self.titleElement,
        })
        self.titleBar.element.id = "titleBar"
        self.listPanel.appendChild(self.titleBar.element)

        // Game & Mode

        self.gameElement = document.createElement("select")
        Object.entries(self.gameOptions).forEach(function([key, value]) {
            const element = document.createElement("option")
            element.value = key
            element.textContent = value.toUpperCase()
            element.selected = key == self.v
            self.gameElement.appendChild(element)
        })
        self.gameElement.value = self.v
        self.gameElement.addEventListener("change", function() {
            this.blur()
            self.setGameVersion(parseInt(this.value))
        })
        self.gameElement.title = "V"

        self.modeButton = gtadb.Button({
            click: function() {
                self.setMapMode(self.mapMode == "gta" ? "googlemaps" : "gta")
            },
            text: self.mapMode == "gta" ? "GOOGLE MAPS" : "GAME MAP",
            tooltip: "G"
        })

        self.dimensionButton = gtadb.Button({
            click: function() {
                self.setDimension(self.dimension == "2d" ? "3d" : "2d")
            },
            text: self.dimension == "2d" ? "3D" : "2D",
            tooltip: "⇧ D"
        })

        self.mainBar = gtadb.Bar({
            buttons: [self.modeButton, self.dimensionButton],
            element: self.gameElement
        })
        self.mainBar.element.id = "mainBar"
        self.listPanel.appendChild(self.mainBar.element)

        // Find

        self.findElement = document.createElement("input")
        self.findElement.id = "find"
        self.findElement.type = "text"
        self.findElement.value = self.find
        self.findElement.placeholder = "FIND"
        self.findElement.autocomplete = "off"
        self.findElement.spellcheck = false
        self.findElement.title = "F"
        self.findElement.addEventListener("change", function(e) {
            self.findElement.blur()
            setTimeout(function() {
                // allow for clear button
                self.findAndFilterLandmarks(self.findElement.value, self.filter)
            })
        })
        self.findElement.addEventListener("input", function(e) {
            self.clearFindButton.element.style.display = self.findElement.value ? "block" : "none"
        })

        self.clearFindButton = gtadb.Button({
            mousedown: function() {
                self.findElement.value = ""
                self.findAndFilterLandmarks("", self.filter)
                self.clearFindButton.element.style.display = "none"
            },
            text: "CLEAR",
            tooltip: "⇧ F"
        })
        self.clearFindButton.element.style.display = self.find ? "block" : "none"

        self.findBar = gtadb.Bar({
            buttons: [self.clearFindButton],
            element: self.findElement
        })
        self.findBar.element.id = "findBar"
        self.listPanel.appendChild(self.findBar.element)

        // Filter

        self.filterElement = document.createElement("select")
        Object.entries(self.filterOptions).forEach(function([key, value]) {
            const element = document.createElement("option")
            element.value = key
            element.textContent = ("Filter: " + value).toUpperCase()
            element.selected = key == self.filter
            self.filterElement.appendChild(element)
        })
        self.filterElement.value = self.filter
        self.filterElement.addEventListener("change", function() {
            this.blur()
            self.clearFilterButton.element.style.display = this.value == "all" ? "none" : "block"
            self.findAndFilterLandmarks(self.find, this.value)
        })

        self.clearFilterButton = gtadb.Button({
            mousedown: function() {
                self.filterElement.value = "all"
                self.clearFilterButton.element.style.display = "none"
                self.findAndFilterLandmarks(self.find, "all")
            },
            text: "CLEAR",
        })
        self.clearFilterButton.element.style.display = self.filter == "all" ? "none" : "block"

        self.filterBar = gtadb.Bar({
            buttons: [self.clearFilterButton],
            element: self.filterElement
        })
        self.filterBar.element.id = "filterBar"
        self.listPanel.appendChild(self.filterBar.element)

        // Sort

        self.sortElement = document.createElement("select")
        Object.entries(self.sortOptions).forEach(function([key, value]) {
            const element = document.createElement("option")
            element.value = key
            element.textContent = ("Sort by " + value).toUpperCase()
            element.selected = key == self.sort
            self.sortElement.appendChild(element)
        })
        self.sortElement.value = self.sort
        self.sortElement.addEventListener("change", function() {
            this.blur()
            self.sortLandmarks(this.value)
            self.renderList()
            self.scrollToLandmark()
        })
        self.sortBar = gtadb.Bar({
            buttons: [],
            element: self.sortElement
        })
        self.sortBar.element.id = "sortBar"
        self.sortBar.element.addEventListener("click", function(e) {
            if (e.target == self.sortBar.element) {
                self.listBody.scrollTo(0, 0)
            }
        })
        self.listPanel.appendChild(self.sortBar.element)

        // List

        self.listBody = document.createElement("div")
        self.listBody.id = "listBody"
        self.listPanel.appendChild(self.listBody)

        // Status

        self.listStatusElement = document.createElement("div")

        self.removeItemButton = gtadb.Button({
            click: function() {
                self.removeLandmark()
            },
            text: "REMOVE",
            tooltip: "DELETE"
        })
        self.removeItemButton.element.classList.add("auth")

        self.addItemButton = gtadb.Button({
            click: function() {
                self.addLandmark()
            },
            text: "ADD",
            tooltip: "A"
        })
        self.addItemButton.element.classList.add("auth")

        self.listStatusBar = gtadb.Bar({
            border: "top",
            buttons: [self.removeItemButton, self.addItemButton],
            element: self.listStatusElement
        })
        self.listStatusBar.element.id = "listStatusBar"
        self.listStatusBar.element.addEventListener("click", function(e) {
            if (e.target == self.listStatusBar.element) {
                self.listBody.scrollTo(0, self.landmarks.length * 32)
            }
        })
        self.renderStatus()
        self.listPanel.appendChild(self.listStatusBar.element)

        // Item

        self.itemPanel = document.createElement("div")
        self.itemPanel.className = "mapPanel"
        self.itemPanel.id = "itemPanel"
        self.maps.element.appendChild(self.itemPanel)

        self.itemId = document.createElement("div")
        self.itemId.id = "itemId"

        self.editItemButton = gtadb.Button({
            click: function() {
                self.startEditing()
            },
            text: "EDIT",
            tooltip: "E"
        })
        self.editItemButton.element.id = "editItemButton"
        self.editItemButton.element.classList.add("auth")

        self.closeItemButton = gtadb.Button({
            click: function() {
                self.selectLandmark(null)
            },
            text: "CLOSE",
            tooltip: "ESC"
        })

        self.itemBar = gtadb.Bar({
            buttons: [self.editItemButton, self.closeItemButton],
            element: self.itemId
        })
        self.itemBar.element.id = "itemBar"
        self.itemPanel.appendChild(self.itemBar.element)

        self.itemBody = document.createElement("div")
        self.itemBody.id = "itemBody"
        self.itemPanel.appendChild(self.itemBody)

        self.itemIgAddress = document.createElement("div")
        self.itemIgAddress.id = "itemIgAddress"
        self.itemIgAddress.className = "address"
        self.itemBody.appendChild(self.itemIgAddress)

        self.itemIgCoordinates = document.createElement("div")
        self.itemIgCoordinates.className = "coordinates"
        self.itemBody.appendChild(self.itemIgCoordinates)

        self.itemIgPhoto = document.createElement("div")
        self.itemIgPhoto.className = "photo"
        self.itemBody.appendChild(self.itemIgPhoto)

        self.editItemIgPhoto = gtadb.Input({
            change: function(value) {
                self.editLandmark(self.l, "ig_photo", value)
            },
            height: 139.5,
            type: "file",
            value: "",
            width: 248
        })
        self.editItemIgPhoto.element.id = "editItemIgPhoto"
        self.editItemIgPhoto.element.classList.add("auth")
        self.itemBody.appendChild(self.editItemIgPhoto.element)

        self.itemRlAddress = document.createElement("div")
        self.itemRlAddress.id = "itemRlAddress"
        self.itemRlAddress.className = "address"
        self.itemBody.appendChild(self.itemRlAddress)

        self.itemRlCoordinates = document.createElement("div")
        self.itemRlCoordinates.className = "coordinates"
        self.itemBody.appendChild(self.itemRlCoordinates)

        self.itemRlPhoto = document.createElement("div")
        self.itemRlPhoto.className = "photo"
        self.itemBody.appendChild(self.itemRlPhoto)

        self.editItemRlPhoto = gtadb.Input({
            change: function(value) {
                self.editLandmark(self.l, "rl_photo", value)
            },
            height: 139.5,
            type: "file",
            value: "",
            width: 248
        })
        self.editItemRlPhoto.element.id = "editItemRlPhoto"
        self.editItemRlPhoto.element.classList.add("auth")
        self.itemBody.appendChild(self.editItemRlPhoto.element)

        self.itemTags = document.createElement("div")
        self.itemTags.id = "itemTags"
        self.itemBody.appendChild(self.itemTags)

        self.itemEdited = document.createElement("div")
        self.itemEdited.id = "itemEdited"
        self.itemBody.appendChild(self.itemEdited)
 
        // Coordinates

        self.coordinatesPanel = document.createElement("div")
        self.coordinatesPanel.id = "coordinatesPanel"
        self.coordinatesPanel.className = "mapPanel rounded"
        self.maps.element.appendChild(self.coordinatesPanel)

        self.coordinatesElement = document.createElement("div")
        self.coordinatesElement.id = "coordinatesElement"

        self.coordinatesBar = gtadb.Bar({
            border: "top",
            element: self.coordinatesElement
        })
        self.coordinatesBar.element.id = "coordinatesBar"
        self.coordinatesPanel.appendChild(self.coordinatesBar.element)

        // Dialog Layer

        self.dialogLayer = gtadb.DialogLayer()
        self.dialogLayer.element.id = "dialogLayer"
        self.maps.element.appendChild(self.dialogLayer.element)

        // About Dialog

        self.aboutThisMapElement = document.createElement("div")
        self.aboutThisMapElement.style.margin = "8px"
        self.aboutThisMapElement.innerHTML = `<p><b>map.gtadb.org</b>
            is an interactive map of Grand Theft Auto IV, V and VI that
            includes all landmarks that have been identified so far.</p>
            <p>Our current goal is to find the real-life equivalent of
            every single in-game building in GTA VI. This is going to be
            a collaborative effort, way beyond the release of the game.</p>
            <p>Huge thanks to all contributors, on the GTA VI Mapping
            Discord and elsewhere!</p>`

        self.sourceCodeElement = document.createElement("div")
        self.sourceCodeElement.style.margin = "8px"
        self.sourceCodeElement.innerHTML = `<p>This website, including
            the GTA map application, is free Open Source software
            (MIT License), written in JavaScript and Python.</p>
            <p>You can get the source code on GitHub. That's also the
            best place to request features or report bugs.</p>
            <p><a href="https://github.com/rolux/gtadb.org"
            target="_blank">https://github.com/rolux/gtadb.org</a></p>
            <p>Please note that this is a desktop app, intentionally.
            It is not supposed to work on mobile. Also: everything 3D is
            still somewhat experimental, and GTA VI elevation data may
            still be in flux.<p>`

        self.landmarkDataElement = document.createElement("div")
        self.landmarkDataElement.style.margin = "8px"
        self.landmarkDataElement.innerHTML = `<p>You are welcome
            to use the landmarks data, photos and map tiles for your own
            purposes.</p>
            <p>The latest versions (CC-BY 4.0) can always be found on
            GitHub:</p>
            <p><tt>git clone https://github.com/rolux/gtadb.org</tt></p>
            <p>To update, simply:</p>
            <p><tt>cd gtadb.org<br/>
            git pull</tt></p>`

        self.keyboardShortcutsElement = document.createElement("div")
        self.keyboardShortcutsElement.style.margin = "8px"
        self.keyboardShortcutsElement.innerHTML = `<table>
            <tr><td>0 1 2 3 4 5 6 7 8 9</td><td>Set zoom level</td></tr>
            <tr><td>&ndash;</td><td>Zoom out</td></tr>
            <tr><td>=</td><td>Zoom in</td></tr>
            <tr><td>WHEEL</td><td>Zoom</td></tr>
            <tr><td>← → ↑ ↓</td><td>Pan (2D)</td></tr>
            <tr><td>W A S D</td><td>Pan (3D)</td></tr>
            <tr><td>← →</td><td>Rotate (3D)</td></tr>
            <tr><td>↑ ↓</td><td>Pitch (3D)</td></tr>
            <tr><td>DRAG</td><td>Move (3D)</td></tr>
            <tr><td>CMD+DRAG</td><td>Rotate (3D)</td></tr>
            <tr><td>&nbsp;</td><td>&nbsp;</td></tr>
            <tr><td>V</td><td>Switch game version (GTA IV/V/VI)</td></tr>
            <tr><td>G</td><td>Switch map mode (GTA/Google Maps)</td></tr>
            <tr><td>⇧ D</td><td>Switch map view (2D/3D)</td></tr>
            <tr><td>T</td><td>Cycle through tile sets (GTA) or map types (Google Maps)</td></tr>
            <tr><td>⇧ T</td><td>Cycle in reverse order</td></tr>
            <tr><td>O</td><td>Toggle overlays (GTA VI)</td></tr>
            <tr><td>ESC</td><td>Exit StreetView</td></tr>
            <tr><td>&nbsp;</td><td>&nbsp;</td></tr>
            <tr><td>F</td><td>Find</td></tr>
            <tr><td>F \\ ENTER</td><td>Hide all markers</td></tr>
            <tr><td>⇧ F</td><td>Clear find</td></tr>
            <tr><td>C</td><td>Copy coordinates to clipboard</td></tr>
            <tr><td>ENTER</td><td>Focus on selected landmark</td></tr>
            <tr><td>↑ ↓</td><td>Select previous / next landmark</td></tr>
            <tr><td>← →</td><td>Select first / last landmark</td></tr>
            <tr><td>ESC</td><td>Deselect landmark</td></tr>
            <tr><td>TAB</td><td>Switch focus between map and list</td></tr>
            <tr><td>H</td><td>Toggle UI</td></tr>
            <tr><td>&nbsp;</td><td>&nbsp;</td></tr>
            <tr><td>.</td><td>Open About dialog</td></tr>
            <tr><td>,</td><td>Open Settings dialog</td></tr>
            <tr><td>SPACE</td><td>Toggle photo dialog</td></tr>
            <tr><td>← →</td><td>Switch photo</td></tr>
            <tr><td>ESC</td><td>Close dialog</td></tr>
            <tr><td>&nbsp;</td><td>&nbsp;</td></tr>
            <tr><td>A</td><td>Add landmark</td></tr>
            <tr><td>E</td><td>Edit landmark</td></tr>
            <tr><td>⇧ C</td><td>Copy addresses and tags</td></tr>
            <tr><td>⇧ V</td><td>Paste addresses and tags</td></tr>
            <tr><td>DEL</td><td>Remove landmark</td></tr>
            </table>`

        self.editingGuidelinesElement = document.createElement("div")
        self.editingGuidelinesElement.style.margin = "8px"
        self.editingGuidelinesElement.innerHTML = `<p class="title">Who can edit the landmarks?</p>
            <p>Accounts are invite-only. If you can think of anyone who would be a great
            contributor, please get in touch on the Discord.</p>
            <p class="title">What qualifies as a landmark?</p>
            <p>In principle, everything that is based on something in real life, including
            natural features. If a landmark contains other landmarks, it doesn't have to be
            added. For example, rather than adding "Key Lento", add buildings on Key Lento.
            Potential exceptions are beaches or parks containing other landmarks, or
            buildings with multiple businesses.</p>
            <p class="title">IDs</p>
            <p>IDs are assigned sequentially and are not supposed to mean anything. Each ID
            is tied to one specific in-game landmark – so in case a marker is associated
            with the wrong landmark, don't edit the address, but move the marker to the
            correct location.</p>
            <p class="title">In-game addresses</p>
            <p>The standard format is "Name, Street Address, City". If there is no name, it
            can be left out. If the landmark is not in a specific city or town, use the
            county name instead. If we don't even know the county, use "Leonida". But don't
            add unnecessary county or state names, like "..., Vice City, Vice-Dale County,
            Leondia".</p>
            <p class="title">In-game coordinates</p>
            <p>For now, they can be approximate, based on the most accurate map. Once there
            is an official map, markers can be moved to their precise in-game location.</p>
            <p class="title">In-game photos</p>
            <p>For now, they are not strictly needed, other than for disambiguation
            purposes. In cases where we have no information for the landmark, it's a good
            idea to add a photo to make it obvious what the marker is referring to. If
            you're adding a screenshot from an inofficial source, please add a tag (L1, L2
            L3, L4, L5) to make sure the image is not visible to the general public.
            Preferred aspect ratios are 16:9 or 1:1.</p>
            <p class="title">Real-life addresses</p>
            <p>The standard format is "Name, Street Address, FL 12345, USA". If there is no
            name, it can be left out. Generally, the address should be chosen so that Google
            Maps can translate it to the correct coordinates. In some cases, Plus Codes
            (like in "Sombrero Key Light, JVHQ+5M, Marathon, FL, USA") are the best choice.
            If the name of a landmark has changed since the scouting period (2015-2016),
            then the original name from that period should be used.
            </p>
            <p class="title">Real-life coordinates</p>
            <p>These are based on the real-life address and cannot be edited, since we want
            addresses and coordinates to stay in sync.</p>
            <p class="title">Real-life photos</p>
            <p>Again, these are not strictly needed for now. Once the game has been released,
            the goal is to add matching in-game and real-life photos that best convey the
            similarities. Preferred aspect ratios are 16:9 or 1:1.</p>
            <p class="title">Tags</p>
            <p>Tags can be anything. Common tags are CLOSED (for real-life businesses that were
            shut down since the 2015 scouting period), DEMOLISHED (for structures that no longer
            exist in real life), ENTERABLE (for in-game buildings with interiors), EVENTS (for places
            we only know of by way of the 2022 events list), REUSED (for duplicated building assets),
            RESTRICTED (for areas that are not freely accessible in game) and UNCONFIRMED (for
            speculative real-life matches).
            Tags can also be used for a taxonomy of landmark types. A good set of types
            may be AGRICULTURE, CONSTRUCTION, GOVERNMENT, HOTEL, INDUSTRIAL, LANDMARK, LEISURE,
            MIXED, NATURAL, OFFICE, PUBLIC, RESIDENTIAL, RESTAURANT, RETAIL, TRANSPORTATION,
            UTILITIES, OTHER. But this is not set in stone.</p>`

        self.aboutPanel = gtadb.Panel({
            height: 512,
            elements: {
                "About This Map": self.aboutThisMapElement,
                "Source Code": self.sourceCodeElement,
                "Landmark Data": self.landmarkDataElement,
                "Keyboard Shortcuts": self.keyboardShortcutsElement,
                "Editing Guidelines": self.editingGuidelinesElement,
            },
            width: 768
        })

        self.switchToSettingsButton = gtadb.Button({
            "click": function() {
                self.aboutDialog.close()
                self.settingsDialog.open()
            },
            "text": "SETTINGS",
            "tooltip": ","
        })

        self.aboutDialog = gtadb.Dialog({
            buttons: [self.switchToSettingsButton],
            onClose: function() {
                self.setFocus("list")
            },
            content: self.aboutPanel.element,
            height: 544,
            layer: self.dialogLayer,
            title: "GTA Landmarks Map",
            width: 768
        })
        self.aboutDialog.element.id = "aboutDialog"

        // Settings Dialog

        self.mapSettingsElement = document.createElement("div")
        self.mapSettingsElement.style.margin = "8px"

        self.gameVersionSelect = document.createElement("select")
        self.vs.forEach(function(v) {
            const element = document.createElement("option")
            element.value = v
            element.textContent = "GAME VERSION: GTA " + ({4: "IV", 5: "V", 6: "VI"}[v])
            element.selected = v == self.v
            self.gameVersionSelect.appendChild(element)
        })
        self.gameVersionSelect.value = self.v
        self.gameVersionSelect.addEventListener("change", function() {
            this.blur()
            self.setGameVersion(this.value)
        })
        self.mapSettingsElement.appendChild(self.gameVersionSelect) 

        self.mapModeSelect = document.createElement("select")
        self.mapModes.forEach(function(mapMode) {
            const element = document.createElement("option")
            element.value = mapMode
            element.textContent = ("MAP MODE: " + mapMode.replace("googlemaps", "google maps")).toUpperCase()
            element.selected = mapMode == self.mapMode
            self.mapModeSelect.appendChild(element)
        })
        self.mapModeSelect.value = self.mapMode
        self.mapModeSelect.addEventListener("change", function() {
            this.blur()
            self.setMapMode(this.value)
        })
        self.mapSettingsElement.appendChild(self.mapModeSelect)

        self.mapDimensionSelect = document.createElement("select")
        self.dimensions.forEach(function(dimension) {
            const element = document.createElement("option")
            element.value = dimension
            element.textContent = "GTA MAP TYPE: " + dimension.toUpperCase()
            element.selected = dimension == self.dimension
            self.mapDimensionSelect.appendChild(element)
        })
        self.mapDimensionSelect.value = self.dimension
        self.mapDimensionSelect.addEventListener("change", function() {
            this.blur()
            self.setDimension(this.value)
        })
        self.mapSettingsElement.appendChild(self.mapDimensionSelect)

        self.tileSetIVSelect = document.createElement("select")
        self.defaults.gta4.tileSets.forEach(function(tileSet) {
            const element = document.createElement("option")
            element.value = tileSet
            element.textContent = ("GTA IV TILE SET: " + tileSet).toUpperCase()
            element.selected = tileSet == self.gta4.tileSet
            self.tileSetIVSelect.appendChild(element)
        })
        self.tileSetIVSelect.value = self.gta4.tileSet
        self.tileSetIVSelect.addEventListener("change", function() {
            this.blur()
            self.gta4.tileSet = this.value
            if (self.v == 4) { // FIXME: shouldn't be needed
                self.tileSet = self.gta4.tileSet
                self.maps.set({tileSet: self.tileSet})
            }
            self.setUserSettings()
        })
        self.mapSettingsElement.appendChild(self.tileSetIVSelect)

        self.tileSetVSelect = document.createElement("select")
        self.defaults.gta5.tileSets.forEach(function(tileSet) {
            const element = document.createElement("option")
            element.value = tileSet
            element.textContent = ("GTA V TILE SET: " + tileSet).toUpperCase()
            element.selected = tileSet == self.gta5.tileSet
            self.tileSetVSelect.appendChild(element)
        })
        self.tileSetVSelect.value = self.gta5.tileSet
        self.tileSetVSelect.addEventListener("change", function() {
            this.blur()
            self.gta5.tileSet = this.value
            if (self.v == 5) { // FIXME: shouldn't be needed
                self.tileSet = self.gta5.tileSet
                self.maps.set({tileSet: self.tileSet})
            }
            self.setUserSettings()
        })
        self.mapSettingsElement.appendChild(self.tileSetVSelect)

        self.tileSetVISelect = document.createElement("select")
        self.getAvailableTileSets().forEach(function(tileSet) {
            const element = document.createElement("option")
            element.value = tileSet
            element.textContent = ("GTA VI TILE SET: " + tileSet.replace(",", " V")).toUpperCase()
            element.selected = tileSet == self.gta6.tileSet
            self.tileSetVISelect.appendChild(element)
        })
        self.tileSetVISelect.value = self.gta6.tileSet
        self.tileSetVISelect.addEventListener("change", function() {
            this.blur()
            self.gta6.tileSet = this.value
            if (self.v == 6) { // FIXME: shouldn't be needed
                self.tileSet = self.gta6.tileSet
                self.maps.set({tileSet: self.tileSet})
            }
            self.setUserSettings()
        })
        self.mapSettingsElement.appendChild(self.tileSetVISelect)

        self.tileOverlaysSelect = document.createElement("select")
        ;["off", "on"].forEach(function(value, i) {
            const element = document.createElement("option")
            element.value = i
            element.textContent = ("GTA VI TILE OVERLAYS: " + value).toUpperCase()
            element.selected = value == self.tileOverlays
            self.tileOverlaysSelect.appendChild(element)
        })
        self.tileOverlaysSelect.value = self.tileOverlays
        self.tileOverlaysSelect.addEventListener("change", function() {
            this.blur()
            self.tileOverlays = this.value
            self.setUserSettings()
            self.maps.set({tileOverlays: self.tileOverlays})
        })
        self.mapSettingsElement.appendChild(self.tileOverlaysSelect)

        self.mapTypeSelect = document.createElement("select")
        self.defaults.googlemaps.mapTypes.forEach(function(mapType) {
            const element = document.createElement("option")
            element.value = mapType
            element.textContent = ("GOOGLE MAPS MAP TYPE: " + mapType).toUpperCase()
            element.selected = mapType == self.googlemaps.mapType
            self.mapTypeSelect.appendChild(element)
        })
        self.mapTypeSelect.value = self.googlemaps.mapType
        self.mapTypeSelect.addEventListener("change", function() {
            this.blur()
            self.setMapType(this.value)
        })
        self.mapSettingsElement.appendChild(self.mapTypeSelect)

        self.markerStyleSelect = document.createElement("select")
        self.markerStyles.forEach(function(markerStyle) {
            const element = document.createElement("option")
            element.value = markerStyle
            element.textContent = ("Marker style: " + markerStyle).toUpperCase()
            element.selected = markerStyle == self.markerStyle
            self.markerStyleSelect.appendChild(element)
        })
        self.markerStyleSelect.value = self.markerStyle
        self.markerStyleSelect.addEventListener("change", function() {
            this.blur()
            self.markerStyle = this.value
            self.setUserSettings()
            self.maps.set({markerStyle: self.markerStyle})
        })
        self.mapSettingsElement.appendChild(self.markerStyleSelect)

        self.appearanceElement = document.createElement("div")
        self.appearanceElement.style.margin = "8px"

        self.themeSelect = document.createElement("select")
        self.themes.forEach(function(theme) {
            const element = document.createElement("option")
            element.value = theme
            element.textContent = ("Theme: " + theme).toUpperCase()
            element.selected = theme == self.theme
            self.themeSelect.appendChild(element)
        })
        self.themeSelect.value = self.theme
        self.themeSelect.addEventListener("change", function() {
            this.blur()
            self.theme = this.value
            self.setUserSettings()
            self.setTheme()
        })
        self.appearanceElement.appendChild(self.themeSelect)

        self.colorSchemeSelect = document.createElement("select")
        self.colorSchemes.forEach(function(colorScheme) {
            const element = document.createElement("option")
            element.value = colorScheme
            element.textContent = ("Color Scheme: " + colorScheme).toUpperCase()
            element.selected = colorScheme == self.colorScheme
            self.colorSchemeSelect.appendChild(element)
        })
        self.colorSchemeSelect.value = self.colorScheme
        self.colorSchemeSelect.addEventListener("change", function() {
            this.blur()
            self.colorScheme = this.value
            self.setUserSettings()
            self.maps.set({colorScheme: self.colorScheme})
        })
        self.appearanceElement.appendChild(self.colorSchemeSelect)

        self.createAccountForm = gtadb.Form({
            buttonText: "CREATE ACCOUNT",
            click: function(data) {
                self.api.createAccount(
                    data.inviteCode,
                    data.username,
                    data.password,
                    data.repeatPassword
                ).then(function([username, sessionId, profileColor]) {
                    self.onLogin(username, sessionId, profileColor)
                }).catch(function(error) {
                    self.createAccountForm.setMessage("error", error.message)
                })
            },
            inputs: {
                "inviteCode": ["INVITE CODE", "text", ""],
                "username": ["USERNAME", "text", ""],
                "password": ["PASSWORD", "password", ""],
                "repeatPassword": ["REPEAT PASSWORD", "password", ""]
            },
            width: 496
        })
        self.createAccountForm.element.style.margin = "8px"

        self.changePasswordForm = gtadb.Form({
            buttonText: "CHANGE PASSWORD",
            click: function(data) {
                self.api.changePassword(
                    self.username,
                    data.oldPassword,
                    data.newPassword,
                    data.repeatNewPassword
                ).then(function() {
                    self.changePasswordForm.setMessage("ok", "Password changed")
                }).catch(function(error) {
                    self.changePasswordForm.setMessage("error", error.message)
                })
            },
            inputs: {
                "username": ["USERNAME", "text", self.username],
                "oldPassword": ["OLD PASSWORD", "password", ""],
                "newPassword": ["NEW PASSWORD", "password", ""],
                "repeatNewPassword": ["REPEAT NEW PASSWORD", "password", ""]                
            },
            width: 496,
            _readonly: ["username"] // only present to prevent find input autofill
        })
        self.changePasswordForm.element.style.margin = "8px"

        self.loginForm = gtadb.Form({
            buttonText: "LOGIN",
            click: function(data) {
                self.api.login(
                    data.username,
                    data.password
                ).then(function([username, sessionId, profileColor]) {
                    self.onLogin(username, sessionId, profileColor)
                }).catch(function(error) {
                    self.loginForm.setMessage("error", error.message)
                })
            },
            inputs: {
                "username": ["USERNAME", "text", ""],
                "password": ["PASSWORD", "password", ""]
            },
            width: 496
        })
        self.loginForm.element.style.margin = "8px"

        self.logoutForm = gtadb.Form({
            buttonText: "LOGOUT",
            click: function() {
                self.api.logout().then(function() {
                    self.onLogout()
                }).catch(function(error) {

                })
            },
            inputs: {
                "username": ["USERNAME", "text", self.username],
            },
            width: 496,
            _readonly: ["username"]
        })
        self.logoutForm.element.style.margin = "8px"

        self.settingsPanel = gtadb.Panel({
            height: 512,
            elements: self.sessionId ? {
                "Map Settings": self.mapSettingsElement,
                "Appearance": self.appearanceElement,
                "Change Password": self.changePasswordForm.element,
                "Logout": self.logoutForm.element,
            } : {
                "Map Settings": self.mapSettingsElement,
                "Appearance": self.appearanceElement,
                "Create Account": self.createAccountForm.element,
                "Login": self.loginForm.element,
            },
            width: 768
        })

        self.switchToAboutButton = gtadb.Button({
            "click": function() {
                self.settingsDialog.close()
                self.aboutDialog.open()
            },
            "text": "ABOUT",
            "tooltip": "."
        })

        self.settingsDialog = gtadb.Dialog({
            buttons: [self.switchToAboutButton],
            onClose: function() {
                self.setFocus("list")
            },
            content: self.settingsPanel.element,
            height: 544,
            layer: self.dialogLayer,
            title: "Settings",
            width: 768
        })
        self.settingsDialog.element.id = "settingsDialog"

        // Photo Dialog

        self.switchPhotoButton = gtadb.Button({
            click: function() {
                self.switchPhoto()
            },
            text: "SWITCH",
            tooltip: "← / →"
        })
        self.photoDialog = gtadb.Dialog({
            buttons: [self.switchPhotoButton],
            onClose: function() {
                self.setFocus("list")
            },
            content: document.createElement("div"),
            layer: self.dialogLayer,
            title: ""
        })
        self.photoDialog.element.id = "photoDialog"

    }

    // Map /////////////////////////////////////////////////////////////////////////////////////////

    self.animate = function(immediate=false) {
        self.maps.set({
            x: self.targetX,
            y: self.targetY,
            z: self.targetZ,
            immediate: immediate,
        })
    }

    self.renderMarkers = function() {
        self.maps.set({
            currentLandmarks: self.currentLandmarks,
            selected: self.l,
        })
    }

    self.renderMap = function() {
        self.maps.set({
            x: self.x,
            y: self.y,
            z: self.z,
            immediate: true,
        })
    }

    self.setHash = function() {
        const hash = {
            4: "IV", 5: "V", 6: "VI"
        }[self.v] + "," + [
            self.targetX, self.targetY, self.targetZ
        ].map(function (v) {
            return v.toFixed(3)
        }).join(",") + (self.l ? "," + self.l : "")
        if (window.location.hash.slice(1) != hash) {
            // history.replaceState(null, "", "#" + hash)
            window.location.hash = hash
        }
    }

    self.setTarget = function(x, y, z, immediate=false) {
        self.maps.set({
            x: x,
            y: y,
            z: z,
            immediate: immediate,
        })
    }

    // Landmarks ///////////////////////////////////////////////////////////////////////////////////

    self.addLandmark = function() {
        self.api.addLandmark(self.v, [self.x, self.y]).then(function(ret) {
            if (ret.status == "ok") {
                self.clearFindAndFilter()
                let landmark = self.parseLandmark(ret.id, ret.data)
                self.landmarks.push(landmark)
                self.landmarksById[ret.id] = landmark
                self.landmarksIndexById[ret.id] = self.landmarks.length - 1
                self.currentLandmarks.push(landmark)
                self.maps.set({
                    landmarks: self.landmarks,
                    currentLandmarks: self.currentLandmarks,
                })
                self.selectLandmark(ret.id)
                self.renderMarkers()
                self.renderList()
                self.renderStatus()
                self.startEditing()
            } else {
                console.log(ret)
            }
        })
    }

    self.enqueueLandmarkEdit = function(edit) {
        const operation = self.landmarkEditQueue.then(edit)
        self.landmarkEditQueue = operation.catch(function() {})
        return operation
    }

    self.updateLandmark = function(game, id, data, pan = false) {
        if (game !== self.v || !self.landmarksById[id]) {
            return
        }
        const landmark = self.parseLandmark(id, data)
        let index = self.landmarksIndexById[id]
        if (index !== void 0) {
            self.landmarks[index] = landmark
        }
        self.landmarksById[id] = landmark
        index = self.currentLandmarksIndexById[id]
        if (index !== void 0) {
            self.currentLandmarks[index] = landmark
        }
        self.maps.set({
            landmarks: self.landmarks,
            currentLandmarks: self.currentLandmarks,
            selected: self.l,
        })
        self.renderList()
        self.renderStatus()
        self.renderItem()
        if (pan && self.mapMode == "googlemaps") {
            self.panGooglemaps(id)
        }
    }

    self.editLandmark = function(id, key, value) {
        const game = self.v
        const session = self.sessionId
        return self.enqueueLandmarkEdit(async function() {
            if (self.sessionId !== session) {
                return
            }
            const ret = await self.api.editLandmark(game, id, key, value)
            const paste = self.pendingMetadataPaste
            if (paste && paste.game === game && paste.id === id) {
                // A save already in flight must not replace the paste preview.
                paste.savedData = ret.data
            } else {
                self.updateLandmark(game, id, ret.data, true)
            }
        }).catch(console.error)
    }

    self.copyLandmarkMetadata = function(landmark) {
        self.clipboard = {
            id: landmark.id,
            igAddress: landmark.data[0],
            rlAddress: landmark.data[3],
            tags: landmark.tags.slice(),
        }
    }

    self.pasteLandmarkMetadata = function(landmark) {
        const copied = self.clipboard
        if (!copied || self.pendingMetadataPaste) {
            return
        }
        const session = self.sessionId
        const {id} = landmark
        const game = self.v
        const paste = {game, id, savedData: landmark.data}
        const fields = [
            [0, "ig_address", copied.igAddress],
            [3, "rl_address", copied.rlAddress],
            [6, "tags", copied.tags],
        ]
        function changed(data, index, value) {
            const saved = data[index]
            return index === 6
                ? saved.length !== value.length || saved.some((tag, i) => tag !== value[i])
                : saved !== value
        }

        const preview = paste.savedData.slice()
        for (const [index, , value] of fields) {
            preview[index] = value
        }
        self.pendingMetadataPaste = paste
        const operation = self.enqueueLandmarkEdit(async function() {
            try {
                for (const [index, key, value] of fields) {
                    if (self.sessionId !== session) {
                        break
                    }
                    if (changed(paste.savedData, index, value)) {
                        const ret = await self.api.editLandmark(game, id, key, value)
                        paste.savedData = ret.data
                    }
                }
            } finally {
                self.pendingMetadataPaste = null
                self.updateLandmark(game, id, paste.savedData)
            }
        })
        self.updateLandmark(game, id, preview)
        return operation.catch(console.error)
    }

    self.removeLandmark = function() {
        self.api.removeLandmark(self.v, self.l).then(function(ret) {
            if (ret.status == "ok") {
                let index = self.landmarksIndexById[self.l]
                if (index !== void 0) {
                    self.landmarks.splice(index, 1)
                    self.landmarksIndexById = self.landmarks.reduce(function(a, landmark, i) {
                        a[landmark.id] = i
                        return a
                    }, {})
                }
                delete self.landmarksById[self.l]
                index = self.currentLandmarksIndexById[self.l]
                if (index !== void 0) {
                    self.currentLandmarks.splice(index, 1)
                    self.currentLandmarksIndexById = self.currentLandmarks.reduce(function(a, landmark, i) {
                        a[landmark.id] = i
                        return a
                    }, {})
                }
                self.l = null
                self.maps.set({
                    landmarks: self.landmarks,
                    currentLandmarks: self.currentLandmarks,
                    selected: null,
                })
                self.selectLandmark(null)
                self.renderList()
                self.renderStatus()
            } else {
                console.log(ret)
            }
        })
    }

    self.parseLandmark = function(id, item) {
        let landmark = {
            "id": id,
            "data": item,
            "idSortString": self.getIdSortString(id),
            "igAddress": item[0],
            "igNameSortString": self.getAddressSortString(item[0], "name"),
            "igAddressSortString": self.getAddressSortString(item[0], "address"),
            "igCoordinates": item[1] && item[1].length ? item[1] : null, // FIXME: item[1] should never be null
            "igPhotoSize": item[2].length ? item[2] : null,
            "igPhotoRatio": item[2].length ? [item[2][0] / item[2][1]] : 0,
            "rlAddress": item[3].replace(/(?<=.)\?$/, ""),
            "rlNameSortString": self.getAddressSortString(item[3].replace(/(?<=.)\?$/, ""), "name"),
            "rlAddressSortString": self.getAddressSortString(item[3].replace(/(?<=.)\?$/, ""), "address"),
            "rlCoordinates": item[4] && item[4].length ? item[4] : null, // FIXME: item[4] should never be null
            "rlStatus": (item[3] == "" || item[3] == "?") ? "unknown" : item[6].includes("unconfirmed") ? "unconfirmed" : "confirmed",
            "rlPhotoSize": item[5].length ? item[5] : null,
            "rlPhotoRatio": item[5].length ? [item[5][0] / item[5][1]] : 0,
            "tags": item[6],
            "color": item[7],
            "edited": item[8],
            "findString": id + "\n" + item[0].toLowerCase() + "\n" + item[3].toLowerCase() + "\n" + item[6].join("\n")
        }
        landmark.title = self.getLandmarkTitle(landmark)
        return landmark
    }

    self.parseLandmarks = function(landmarks) {
        self.landmarks = Object.entries(landmarks).map(function([id, item]) {
            return self.parseLandmark(id, item)
        })
        self.landmarksById = {}
        self.landmarksIndexById = {}
        self.landmarks.forEach(function(landmark, index) {
            self.landmarksById[landmark.id] = landmark
            self.landmarksIndexById[landmark.id] = index
        })
        self.currentLandmarks = self.landmarks.slice()
    }

    self.selectLandmark = function(id, pan) {
        if (id != self.l && self.editing) {
            self.stopEditing()
        }
        self.l = id
        if (pan) {
            const landmark = self.landmarksById[id]
            if (landmark.igCoordinates) {
                self.targetX = landmark.igCoordinates[0]
                self.targetY = landmark.igCoordinates[1]
                self.targetZ = self.z
            }
        }
        self.setHash()
    }

    self.setLandmark = function(id) {
        // only called from setHash
        self.l = id
        self.setUserSettings()
        document.querySelectorAll(".marker.selected").forEach(function(element) {
            element.classList.remove("selected")
        })
        if (self.l) {
            document.querySelectorAll(
                `#marker_${self.l}, #googlemapsMarker_${self.l}`
            ).forEach(function(element) {
                element.classList.add("selected")
            })
        }
        let element = document.querySelector(".item.selected")
        if (element) {
            element.classList.remove("selected")
        }
        element = document.querySelector("#item_" + self.l)
        if (element) {
            element.classList.add("selected")
        }
        self.scrollToLandmark()
        self.updateRemoveItemButton()
        self.renderItem()
        self.maps.set({
            selected: self.l || null,   // no landmark in the hash: undefined, which maps.set would ignore
        })
        if (self.mapMode == "gta") {
            self.panGooglemaps(id)
        }
    }

    self.scrollToLandmark = function() {
        if (!self.l) {
            return
        }
        element = document.querySelector("#item_" + self.l)
        if (!element) {
            return
        }
        element.classList.add("selected")
        const top = 160, bottom = window.innerHeight - 64
        const y = element.getBoundingClientRect().y
        if (y < top) {
            self.listBody.scrollTo(0, self.listBody.scrollTop + y - top)
        } else if (y > bottom) {
            self.listBody.scrollTo(0, self.listBody.scrollTop + y - bottom)
        }
    }

    self.focusLandmark = function() {
        const landmark = self.landmarksById[self.l]
        if (!landmark) {
            return
        }
        if (self.mapMode == "gta") {
            if (!landmark.igCoordinates) {
                return
            }
            self.setTarget(
                landmark.igCoordinates[0],
                landmark.igCoordinates[1],
                Math.max(self.targetZ, 7)   // at least 7, never zooming out
            )
        } else {
            if (!landmark.rlCoordinates) {
                return
            }
            self.maps.exitStreetView()
            self.maps.zoomGooglemaps(16)
            self.panGooglemaps(landmark.id)
        }
    }

    self.sortLandmarks = function(option) {
        self.sort = option
        self.setUserSettings()
        self.currentLandmarks.sort(function(a, b) {
            let sortValues = [a, b].map(function(v) {
                if (self.sort == "igName") {
                    return v.igNameSortString + "\n" + v.igAddressSortString
                } else if (self.sort == "igAddress") {
                    return v.igAddressSortString + "\n" + v.rlAddressSortString
                } else if (self.sort == "igLatitude") {
                    return v.igCoordinates ? -v.igCoordinates[1] : 1e6
                } else if (self.sort == "igLongitude") {
                    return v.igCoordinates ? v.igCoordinates[0] : 1e6
                } else if (self.sort == "rlName") {
                    return v.rlNameSortString + "\n" + v.rlAddressSortString
                } else if (self.sort == "rlAddress") {
                    return v.rlAddressSortString + "\n" + v.igAddressSortString
                } else if (self.sort == "rlLatitude") {
                    return v.rlCoordinates ? -v.rlCoordinates[0] : 1e6
                } else if (self.sort == "rlLongitude") {
                    return v.rlCoordinates ? v.rlCoordinates[1] : 1e6
                } else if (self.sort == "tags") {
                    return [self.getVisibleTags(v).join(", ")].concat(v.igAddress.split(", ").reverse()).join(", ")
                } else if (self.sort == "id") {
                    return v.idSortString
                } else if (self.sort == "edited") {
                    return -v.edited[0]
                }
            })
            return sortValues[0] < sortValues[1] ? -1 : sortValues[0] > sortValues[1] ? 1 : 0
        })
        self.currentLandmarksIndexById = self.currentLandmarks.reduce(function(a, v, i) {
            a[v.id] = i
            return a
        }, {})
    }

    // Photo Dialog ////////////////////////////////////////////////////////////////////////////////

    self.openPhotoDialog = function(landmark, selected) {
        self.dialogPhoto = document.createElement("img")
        const index = selected == "ig" ? 1 : 2
        self.dialogPhoto.src = `photos/${self.v}/${landmark.id},${selected}.jpg?v=${landmark.edited[index]}`
        self.dialogPhoto.id = "dialogPhoto"
        self.photoDialog.set({
            content: self.dialogPhoto,
            title: selected == "ig" ? (landmark.igAddress || "?") : (landmark.rlAddress || "?")
        })
        self.resizePhotoDialog()
        self.switchPhotoButton.element.style.display = self.hasBothPhotos(landmark) ? "block" : "none"
        self.photoDialog.open()
        self.setFocus("dialog")
    }

    self.switchPhoto = function() {
        const landmark = self.landmarksById[self.l]
        if (!self.hasBothPhotos(landmark)) {
            return
        }
        const selected = self.dialogPhoto.src.includes(",ig.jpg") ? "rl" : "ig"
        const index = selected == "ig" ? 1 : 2
        self.dialogPhoto.addEventListener("load", function() {
            self.photoDialog.set({
                title: landmark[selected == "ig" ? "igAddress" : "rlAddress"]
            })
            self.resizePhotoDialog()
        })
        self.dialogPhoto.src = `photos/${self.v}/${self.l},${selected}.jpg?v=${landmark.edited[index]}`
    }

    self.resizePhotoDialog = function() {
        if (!self.dialogPhoto) {
            return
        }
        const margin = 64
        const windowRatio = (window.innerWidth - margin) / (window.innerHeight - margin)
        ///const dialogRatio = self.dialogPhoto.naturalWidth / (self.dialogPhoto.naturalHeight + 32)
        const key = self.dialogPhoto.src.includes(",ig.jpg") ? "igPhotoSize" : "rlPhotoSize"
        const dialogRatio = self.landmarksById[self.l][key][0] / (self.landmarksById[self.l][key][1] + 32)
        let dialogWidth, dialogHeight
        if (dialogRatio >= windowRatio) {
            dialogWidth = window.innerWidth - margin
            dialogHeight = dialogWidth / dialogRatio
        } else {
            dialogHeight = window.innerHeight - margin
            dialogWidth = dialogHeight * dialogRatio
        }
        self.photoDialog.set({
            height: dialogHeight,
            width: dialogWidth
        })
        self.dialogPhoto.style.width = dialogWidth + "px"
        self.dialogPhoto.style.height = dialogHeight - 32 + "px"
    }

    self.closePhotoDialog = function() {
        self.dialogLayer.element.style.display = "none"
        self.photoDialog.style.display = "none"
        self.setFocus("list")
    }

    self.togglePhotoDialog = function() {
        if (document.getElementById("photoDialog")) {
            self.photoDialog.close()
            self.setFocus("list")
            return
        }
        if (!self.l) {
            return
        }
        const landmark = self.landmarksById[self.l]
        if (!landmark || (!landmark.igPhotoSize && !landmark.rlPhotoSize)) {
            return
        }
        self.openPhotoDialog(landmark, landmark.igPhotoSize ? "ig" : "rl")
    }

    self.hasBothPhotos = function(landmark) {
        return landmark.igPhotoSize && landmark.rlPhotoSize && (
            self.sessionId || !self.hasSpecialTag(landmark)
        )
    }

    // Find & Filter ///////////////////////////////////////////////////////////////////////////////

    self.clearFindAndFilter = function() {
        self.find = ""
        self.findElement.value = ""
        self.clearFindButton.element.style.display = "none"
        self.filter = "all"
        self.filterElement.value = "all"
        self.clearFilterButton.element.style.display = "none"
    }

    self.findAndFilterLandmarks = function(find, filter) {
        self.find = find.toLowerCase()
        self.filter = filter
        self.setUserSettings()
        self.currentLandmarks = self.landmarks.filter(function(landmark) {
            let found = self.find[0] == "!" ? !landmark.findString.includes(self.find.substr(1)) : landmark.findString.includes(self.find)
            const hasNewIgPhoto = landmark.igPhotoSize?.[0] == 3840 && landmark.igPhotoSize[1] == 2160 && landmark.edited[1] >= 1795046400
            return found && (
                self.filter == "all" ||
                self.filter == "igNameConfirmed" && landmark.igAddress && landmark.igAddress[0] != "?" && !landmark.igAddress.includes("?,") && landmark.igAddress[0] != '"' ||
                self.filter == "igNameUnconfirmed" && landmark.igAddress[0] != "?" && landmark.igAddress.includes("?,") ||
                self.filter == "igNameUnknown" && (landmark.igAddress[0] == "?" || landmark.igAddress[0] == '"') ||
                self.filter == "igAddressConfirmed" && self.hasStreetName(landmark.igAddress) ||
                self.filter == "igAddressUnknown" && !self.hasStreetName(landmark.igAddress) ||
                self.filter == "igLatLngConfirmed" && landmark.igAddress.slice(-1) != "?" && landmark.igCoordinates !== null ||
                self.filter == "igLatLngUnconfirmed" && landmark.igAddress.slice(-1) == "?" ||
                self.filter == "igLatLngUnknown" && landmark.igCoordinates === null ||
                self.filter == "igWithNewPhoto" && hasNewIgPhoto ||
                self.filter == "igWithoutNewPhoto" && !hasNewIgPhoto ||
                self.filter == "igWithPhoto" && landmark.igPhotoRatio ||
                self.filter == "igWithoutPhoto" && !landmark.igPhotoRatio ||
                self.filter == "igClassified" && landmark.tags.some(function(tag) { return self.landmarkTypes.includes(tag)}) ||
                self.filter == "igUnclassified" && !landmark.tags.some(function(tag) { return self.landmarkTypes.includes(tag)}) ||
                self.filter == "rlLandmarkConfirmed" && landmark.rlStatus == "confirmed" ||
                self.filter == "rlLandmarkUnconfirmed" && landmark.rlStatus == "unconfirmed" ||
                self.filter == "rlLandmarkUnknown" && landmark.rlStatus == "unknown" ||
                self.filter == "rlLatLngMissing" && landmark.rlAddress[0] != "?" && landmark.rlCoordinates === null ||
                self.filter == "rlWithPhoto" && landmark.rlPhotoRatio ||
                self.filter == "rlWithoutPhoto" && !landmark.rlPhotoRatio
            )
        })
        // FIXME: duplicated
        self.currentLandmarksIndexById = self.currentLandmarks.reduce(function(a, v, i) {
            a[v.id] = i
            return a
        }, {})
        if (self.l && self.currentLandmarksIndexById[self.l] === void 0) {
            self.l = null
        }
        self.renderMarkers()
        self.sortLandmarks(self.sort) // update indexById 
        self.renderList()
        self.renderStatus()
        self.selectLandmark(self.l) // scroll into view. calls renderItem
    }

    // Event Handlers

    self.onBlur = function(e) {
        const key = {
            "itemIgAddress": "ig_address",
            "itemRlAddress": "rl_address",
            "itemTags": "tags"
        }[e.target.id]
        let value = e.target.innerText.trim()
        if (key == "tags") {
            value = value.replace(/^TAGS:/, "")
            value = value.split(",").map(function(tag) {
                return tag.trim().replace(" ", "").toLowerCase()
            }).filter(function(tag) {
                return !!tag
            })
        }
        self.editLandmark(e.target.dataset.landmarkId, key, value)
    }

    self.onHashchange = function() {
        let values = window.location.hash.slice(1).split(",")
        if (values.length > 5) {
            values[4] = values.slice(4).join(",")
        }
        let v, l, lx, ly, lz, f
        if (["IV", "V", "VI"].includes(values[0])) {
            v = values[0]
            values = values.slice(1)
        } else {
            v = {4: "IV", 5: "V", 6: "VI"}[self.defaults.v]
        }
        if (values.length) {
            let last = values[values.length - 1]
            if (isNaN(last)) {
                if (self.landmarksById[last]) {
                    l = last
                    if (self.landmarksById[last].igCoordinates) {
                        lx = self.landmarksById[last].igCoordinates[0]
                        ly = self.landmarksById[last].igCoordinates[1]
                        lz = 7
                    } else {
                        lx = self.x
                        ly = self.y
                        lz = self.z
                    }
                } else {
                    const landmarks = self.landmarks.filter(function(landmark) {
                        return landmark.findString.includes(last.toLowerCase())
                    })
                    if (landmarks.length == 1) {
                        l = landmarks[0].id
                        if (landmarks[0].igCoordinates) {
                            lx = landmarks[0].igCoordinates[0]
                            ly = landmarks[0].igCoordinates[1]
                            lz = 7
                        } else {
                            lx = self.x
                            ly = self.y
                            lz = self.z
                        }
                    } else {
                        if (last != self.find && !/^L\d+$/.test(last)) {
                            // last part of hash is find query
                            f = decodeURIComponent(last.replace(/\+/g, " "))
                            self.findElement.value = f
                            self.clearFindButton.element.style.display = "block"
                            self.filterElement.value = "all"
                            self.clearFilterButton.element.style.display = "none"
                            self.findAndFilterLandmarks(f, "all") // this calls selectLandmark, which calls setHash
                        }
                    }
                }
            }
        }
        if (l && self.currentLandmarksIndexById[l] === void 0) {
            // selected landmark is not in current find & filter
            self.clearFindAndFilter()
            self.findAndFilterLandmarks("", "all") // this calls selectLandmark, which calls setHash
        }
        if (l || f || values.length == 4) {
            values = values.slice(0, -1)
        }
        values = values.map(parseFloat)
        if (values.length == 0) {
            values = l ? [lx, ly, lz] : [self.x, self.y, self.z]
        } else if (values.length == 1) {
            values = l ? [lx, ly, values[0]] : [self.x, self.y, values[0]]
        } else if (values.length == 2) {
            values = [values[0], values[1], self.z]
        }
        const hash = v + "," + values.map(function(v, i) {
            const value = [self.x, self.y, self.z][i]
            const minV = [self.minX, self.minY, self.minZ][i]
            const maxV = [self.maxX, self.maxY, self.maxZ][i]
            v = isNaN(v) ? value : self.clamp(v, minV, maxV)
            return v.toFixed(3)
        }).join(",") + (l ? "," + l : "")
        if (hash != window.location.hash.substr(1)) {
            window.location.hash = hash
            return
        }
        //;[self.x, self.y, self.z] = values
        //self.l = l || self.l
        //self.setUserSettings()
        v = {"IV": 4, "V": 5, "VI": 6}[v]
        if (v != self.v) {
            self.v = v
            self.setGameVersion(self.v)
        }
        ;[self.targetX, self.targetY, self.targetZ] = values
        self.l = l
        // animate sets maps x/y/z
        // findAndFilterLandmarks can set maps l and call setHash
        // animate first to avoid mapchange event with stale x/y/z
        if (self.l != self.previousL || !self.isAnimating) {
            self.animate()
        }
        self.findAndFilterLandmarks(self.find, self.filter)
        if (self.l != self.previousL) {
            self.previousL = self.l
            self.setLandmark(l)
        }
    }

    self.onKeydown = function(e) {
        if (e.altKey || e.ctrlKey || e.metaKey) {
            return
        }
        const activeElement = document.activeElement
        if (activeElement.matches("input, textarea") && e.key == "Escape") {
            activeElement.blur()
        }
        if (activeElement.matches("[contenteditable]") && e.key == "Enter") {
            activeElement.blur()
        }
        if (activeElement.matches("input, textarea, [contenteditable]")) {
            return
        }

        if (self.focus != "dialog") {
            if (e.key == " ") {
                e.preventDefault()
                self.togglePhotoDialog()
                return
            } else if (e.key == "Escape" && self.l) {
                self.selectLandmark(null)
                return
            } else if (e.key == "Tab") {
                e.preventDefault()
                if (self.ui && self.focus != "dialog") {
                    if (self.focus == "list") {
                        self.setFocus("map")
                    } else if (self.l) {
                        self.setFocus("list")
                    }
                }
            } else if (e.key == "Enter") {
                const landmark = self.landmarksById[self.l]
                if (landmark && (
                    self.mapMode == "gta" && landmark.igCoordinates ||
                    self.mapMode == "googlemaps" && landmark.rlCoordinates
                )) {
                    e.preventDefault()
                    self.focusLandmark()
                }
            } else if (e.key == "a") {
                if (self.sessionId && self.mapMode == "gta" && self.dimension == "2d") {
                    self.addLandmark()
                }
            } else if (e.key == "c") {
                if (self.coordinates && self.coordinates[2] !== false && self.coordinates[2] !== null) {
                    const text = self.coordinates.map(function(value) {
                        return value.toFixed(3)
                    }).join(", ")
                    navigator.clipboard.writeText(text)
                }
            } else if (e.key == "D") {
                if (self.mapMode == "gta") {
                    e.preventDefault()
                    self.setDimension(self.dimension == "2d" ? "3d" : "2d")
                }
            } else if (e.key == "e") {
                if (self.sessionId && self.l) {
                    self.editing ? self.stopEditing() : self.startEditing()
                }
            } else if (e.shiftKey && (e.key == "C" || e.key == "V")) {
                const landmark = self.landmarksById[self.l]
                if (self.sessionId && landmark) {
                    e.preventDefault()
                    if (!e.repeat) {
                        if (e.key == "C") {
                            self.copyLandmarkMetadata(landmark)
                        } else {
                            self.pasteLandmarkMetadata(landmark)
                        }
                    }
                }
            } else if (e.key == "Delete") {
                if (self.sessionId && self.l) {
                    self.removeLandmark(self.l)
                }
            } else if (e.key == "f") {
                if (self.findElement) {
                    e.preventDefault()
                    self.findElement.focus()
                    self.findElement.select()
                }
            } else if (e.key == "F") {
                if (self.find && self.clearFindButton) {
                    self.clearFindButton.element.dispatchEvent(new Event("mousedown", {bubbles: true}))
                }
            } else if (e.key == "h") {
                self.toggleUI()
            } else if (e.key == "o") {
                if (self.mapMode == "gta") {
                    self.tileOverlays = 1 - self.tileOverlays
                    self.setUserSettings()
                    if (self.v == 6) {
                        self.maps.set({
                            tileOverlays: self.tileOverlays,
                        })
                    }
                }
            } else if (e.key == "t" || e.key == "T") {
                e.preventDefault()
                const direction = e.key == "T" ? -1 : 1
                if (self.mapMode == "gta") {
                    const key = "gta" + self.v
                    const tileSets = self.v == 6 ? self.getAvailableTileSets() : self.defaults[key].tileSets
                    self[key].tileSet = tileSets[(tileSets.indexOf(self[key].tileSet) + direction + tileSets.length) % tileSets.length]
                    self.tileSet = self[key].tileSet
                    self.setUserSettings()
                    self.maps.set({
                        tileSet: self.tileSet,
                    })
                } else {
                    const mapTypes = self.defaults.googlemaps.mapTypes
                    self.setMapType(mapTypes[(mapTypes.indexOf(self.googlemaps.mapType) + direction + mapTypes.length) % mapTypes.length])
                }
            } else if (e.key == "v") {
                self.setGameVersion(self.v == 6 ? 4 : self.v + 1)
            } else if (e.key == ".") {
                if (self.aboutDialog) {
                    self.aboutDialog.open()
                    self.setFocus("dialog")
                }
            } else if (e.key == ",") {
                if (self.settingsDialog) {
                    self.settingsDialog.open()
                    self.setFocus("dialog")
                }
            }
        }

        if (self.focus == "list") {

            if (self.l === null) {
                return
            }
            if (["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp"].includes(e.key)) {
                e.preventDefault()
                const index = self.currentLandmarksIndexById[self.l]
                let id = self.l
                if (e.key == "ArrowDown") {
                    if (index < self.currentLandmarks.length - 1) {
                        id = self.currentLandmarks[index + 1].id
                        self.selectLandmark(id, true)
                        self.panGooglemaps(id)
                    }
                } else if (e.key == "ArrowLeft") {
                    if (index > 0) {
                        id = self.currentLandmarks[0].id
                        self.selectLandmark(id, true)
                        self.panGooglemaps(id)
                    }
                } else if (e.key == "ArrowRight") {
                    if (index < self.currentLandmarks.length - 1) {
                        id = self.currentLandmarks[self.currentLandmarks.length - 1].id
                        self.selectLandmark(id, true)
                        self.panGooglemaps(id)
                    }
                } else if (e.key == "ArrowUp") {
                    if (index > 0) {
                        id = self.currentLandmarks[index - 1].id
                        self.selectLandmark(id, true)
                        self.panGooglemaps(id)
                    }
                }
            } else if (e.key == "g") {
                self.setMapMode(self.mapMode == "gta" ? "googlemaps" : "gta")
            }

        } else if (self.focus == "dialog") {

            if (e.key == "Tab") {
                e.preventDefault()
                return
            }

            if (document.getElementById("aboutDialog")) {
                if (e.key == ",") {
                    self.aboutDialog.close()
                    self.settingsDialog.open()
                } else if (e.key == "Escape") {
                    self.aboutDialog.close()
                    self.setFocus("list")
                }
            } else if (document.getElementById("settingsDialog")) {
                if (e.key == ".") {
                    self.settingsDialog.close()
                    self.aboutDialog.open()
                } else if (e.key == "Escape") {
                    self.settingsDialog.close()
                    self.setFocus("list")
                }
            } else if (document.getElementById("photoDialog")) {
                if (e.key == " ") {
                    e.preventDefault()
                    self.togglePhotoDialog()
                    return
                } else if (e.key == "ArrowLeft" || e.key == "ArrowRight") {
                    self.switchPhoto()
                } else if (e.key == "Escape") {
                    self.photoDialog.close()
                    self.setFocus("list")
                }
            }

            if ("01234567fghftTv".includes(e.key)) {
                self.dialogLayer.element.classList.add("clicked")
            }

        }

    }

    self.onKeyup = function(e) {
        const activeElement = document.activeElement
        if (activeElement.tagName == "INPUT") {
            return
        }
        if (self.dialogLayer) {
            self.dialogLayer.element.classList.remove("clicked")
        }
    }

    self.onPaste = function(e) {
        e.preventDefault()
        const text = (e.clipboardData || window.clipboardData).getData("text/plain")
        document.execCommand("insertText", false, text)
    }

    // Render //////////////////////////////////////////////////////////////////////////////////////

    self.renderItem = function() {

        if (self.l) {

            const landmark = self.landmarksById[self.l]

            self.editItemButton.set({
                click: self.editing ? function() {
                    self.stopEditing()
                } : function() {
                    self.startEditing()
                },
                text: self.editing ? "DONE" : "EDIT",
                title: self.editing ? "": "E"
            })

            self.itemId.innerText = landmark.id

            self.itemBody.classList[self.editing ? "add" : "remove"]("editing")
            self.itemBody.style.borderRightColor = "#" + landmark.color

            if (document.activeElement != self.itemIgAddress) {
                self.itemIgAddress.innerText = landmark.igAddress || "?"
            }
            self.itemIgAddress.dataset.landmarkId = self.l
            if (!self.editing) {
                self.itemIgAddress.removeAttribute("contenteditable")
                self.itemIgAddress.removeEventListener("paste", self.onPaste)
                self.itemIgAddress.removeEventListener("blur", self.onBlur)
            } else {
                self.itemIgAddress.contentEditable = "true"
                self.itemIgAddress.addEventListener("paste", self.onPaste)
                self.itemIgAddress.addEventListener("blur", self.onBlur)
            } 

            self.itemIgCoordinates.innerHTML = ""
            self.itemIgCoordinatesLink = document.createElement("span")
            const coordinates = landmark.igCoordinates
            const elevation = coordinates && self.maps.getElevation(...coordinates)
            const values = Number.isFinite(elevation)
                ? [...coordinates, elevation]
                : coordinates
            self.itemIgCoordinatesLink.innerText = self.formatCoordinates(values, 3)
            if (landmark.igCoordinates) {
                self.itemIgCoordinatesLink.classList.add("link")
                self.itemIgCoordinatesLink.addEventListener("mousedown", function() {
                    if (self.mapMode == "googlemaps") {
                        self.setMapMode("gta")
                    }
                    self.focusLandmark()
                })
            }
            self.itemIgCoordinates.appendChild(self.itemIgCoordinatesLink)
            if (self.editing && (landmark.igCoordinates || self.mapMode == "gta")) {
                let button = document.createElement("span")
                button.id = "editIgCoordinatesButton"
                button.innerText = landmark.igCoordinates ? "REMOVE" : "ADD"
                button.addEventListener("click", function() {
                    self.editLandmark(self.l, "ig_coordinates", landmark.igCoordinates ? [] : [self.x, self.y])
                })
                self.itemIgCoordinates.appendChild(button)
            }

            if (!self.editing) {
                self.itemIgPhoto.innerHTML = ""
                if (landmark.igPhotoRatio) {
                    const width = 248
                    const height = width / landmark.igPhotoRatio
                    self.itemIgPhoto.style.width = width + "px"
                    self.itemIgPhoto.style.height = height + "px"
                    let img = document.createElement("img")
                    img.src = `photos/${self.v}/${landmark.id},ig.jpg?v=${landmark.edited[1]}`
                    img.classList[self.hasSpecialTag(landmark) ? "add" : "remove"]("auth")
                    img.style.width = width + "px"
                    img.style.height = height + "px"
                    img.addEventListener("click", function() {
                        self.openPhotoDialog(landmark, "ig")
                    })
                    self.itemIgPhoto.appendChild(img)
                } else {
                    self.itemIgPhoto.style.height = "139.5px"
                }
            } else {
                if (landmark.igPhotoRatio) {
                    let img = document.createElement("img")
                    img.src = `photos/${self.v}/${landmark.id},ig.jpg?v=${landmark.edited[1]}`
                    const width = 248
                    const height = width / landmark.igPhotoRatio
                    self.editItemIgPhoto.set({height: height, image: img, removeButton: true})
                } else {
                    self.editItemIgPhoto.set({height: 139.5, image: null, removeButton: false, value: ""})
                }
            }
            self.itemIgPhoto.style.display = !self.editing ? "block" : "none"
            self.editItemIgPhoto.element.style.display = !self.editing ? "none" : "block"

            if (document.activeElement != self.itemRlAddress) {
                self.itemRlAddress.innerText = landmark.rlAddress || "?"
            }
            self.itemRlAddress.dataset.landmarkId = self.l
            if (!self.editing) {
                self.itemRlAddress.removeAttribute("contenteditable")
                self.itemRlAddress.removeEventListener("paste", self.onPaste)
                self.itemRlAddress.removeEventListener("blur", self.onBlur)
            } else {
                self.itemRlAddress.contentEditable = "true"
                self.itemRlAddress.addEventListener("paste", self.onPaste)
                self.itemRlAddress.addEventListener("blur", self.onBlur)
            } 

            self.itemRlCoordinates.innerHTML = ""
            self.itemRlCoordinatesLink = document.createElement("span")
            self.itemRlCoordinatesLink.innerText = self.formatCoordinates(landmark.rlCoordinates, 7)
            if (landmark.rlCoordinates) {
                self.itemRlCoordinatesLink.classList.add("link")
                self.itemRlCoordinatesLink.addEventListener("mousedown", function() {
                    if (self.mapMode == "gta") {
                        self.setMapMode("googlemaps")
                    }
                    self.focusLandmark()
                }) 
            }
            self.itemRlCoordinates.appendChild(self.itemRlCoordinatesLink)

            if (!self.editing) {
                self.itemRlPhoto.innerHTML = ""
                if (landmark.rlPhotoRatio) {
                    const width = 248
                    const height = width / landmark.rlPhotoRatio
                    self.itemRlPhoto.style.width = width + "px"
                    self.itemRlPhoto.style.height = height + "px"
                    let img = document.createElement("img")
                    img.src = `photos/${self.v}/${landmark.id},rl.jpg?v=${landmark.edited[2]}`
                    img.style.width = width + "px"
                    img.style.height = height + "px"
                    img.addEventListener("click", function() {
                        self.openPhotoDialog(landmark, "rl")
                    })
                    self.itemRlPhoto.appendChild(img)
                } else {
                    self.itemRlPhoto.style.height = "139.5px"
                }
            } else {
                if (landmark.rlPhotoRatio) {
                    let img = document.createElement("img")
                    img.src = `photos/${self.v}/${landmark.id},rl.jpg?v=${landmark.edited[2]}`
                    const width = 248
                    const height = width / landmark.rlPhotoRatio
                    self.editItemRlPhoto.set({height: height, image: img, removeButton: true})
                } else {
                    self.editItemRlPhoto.set({height: 139.5, image: null, removeButton: false, value: ""})
                }
            }
            self.itemRlPhoto.style.display = !self.editing ? "block" : "none"
            self.editItemRlPhoto.element.style.display = !self.editing ? "none" : "block"

            self.itemTags.dataset.landmarkId = self.l
            if (!self.editing) {
                const visibleTags = self.getVisibleTags(landmark)
                if (visibleTags.length) {
                    self.itemTags.innerText = "TAGS: "
                    visibleTags.forEach(function(tag, i) {
                        let span = document.createElement("span")
                        span.classList.add("link")
                        span.innerText = tag
                        span.addEventListener("click", function() {
                            self.findElement.value = tag.toUpperCase()
                            self.findElement.dispatchEvent(new Event("input", {bubbles: true}))
                            self.findElement.dispatchEvent(new Event("change", {bubbles: true}))
                        })
                        self.itemTags.appendChild(span)
                        if (i < visibleTags.length - 1) {
                            span = document.createElement("span")
                            span.innerText = ", "
                            self.itemTags.appendChild(span)
                        }
                    })
                } else {
                    self.itemTags.innerText = "TAGS: NONE"
                }
                self.itemTags.removeAttribute("contenteditable")
                self.itemTags.removeEventListener("paste", self.onPaste)
                self.itemTags.removeEventListener("blur", self.onBlur)
            } else {
                if (document.activeElement != self.itemTags) {
                    self.itemTags.innerText = landmark.tags.join(", ")
                }
                self.itemTags.contentEditable = "true"
                self.itemTags.addEventListener("paste", self.onPaste)
                self.itemTags.addEventListener("blur", self.onBlur)
            } 

            self.itemEdited.innerText = "LAST EDITED: " + self.formatDate(landmark.edited[0])

            if (self.ui) {
                self.itemPanel.style.display = "block"
                self.coordinatesPanel.classList.remove("rounded")
            }

        } else {
            self.itemPanel.style.display = "none"
            self.coordinatesPanel.classList.add("rounded")
        }

    }

    self.renderList = function() {
        self.listBody.innerHTML = ""
        self.currentLandmarks.forEach(function(landmark) {
            const itemElement = document.createElement("div")
            itemElement.classList.add("item")
            if (landmark.id == self.l) {
                itemElement.classList.add("selected")
            }
            itemElement.id = "item_" + landmark.id
            itemElement.style.borderLeftColor = "#" + landmark.color
            const igElement = document.createElement("div")
            igElement.className = "ig"
            igElement.innerText = self.sort.includes("Address") ? (landmark.igAddress || "?")
                    : (landmark.igAddress || "?") + " | " + (landmark.rlAddress || "?")
            itemElement.appendChild(igElement)
            const rlElement = document.createElement("div")
            rlElement.className = "rl"
            rlElement.innerText = self.sort.includes("Address") ? (landmark.rlAddress || "?")
                    : self.sort.includes("igL") ? self.formatCoordinates(landmark.igCoordinates, 3)
                    : self.sort.includes("rlL") ? self.formatCoordinates(landmark.rlCoordinates, 7)
                    : self.sort == "tags" ? (self.getVisibleTags(landmark).join(", ").toUpperCase() || "NONE")
                    : self.sort == "id" ? landmark.id
                    : self.formatDate(landmark.edited[0])
            itemElement.appendChild(rlElement)
            self.listBody.appendChild(itemElement)
        })
    }

    self.renderStatus = function() {
        self.listStatusElement.innerText = self.currentLandmarks.length + " LANDMARK" + (
            self.currentLandmarks.length == 1 ? "" : "S"
        )
    }

    // Setters /////////////////////////////////////////////////////////////////////////////////////

    self.setDimension = function(dimension) {
        self.dimension = dimension
        if (self.dimension == "3d" && self.editing) {
            self.stopEditing()
        }
        self.setUserSettings()
        self.maps.set({dimension: self.dimension})
        self.updateDimensionButton()
        self.updateAddItemButton()
    }

    self.setFocus = function(focus) {
        self.focus = focus
        if (self.maps) {
            self.maps.set({
                focused: self.focus == "map",
            })
        }
    }

    self.setGameVersion = function(gameVersion) {
        if (self.editing) {
            self.stopEditing()
        }
        self.v = gameVersion
        const key = "gta" + self.v
        ;["x", "y", "z", "l", "find", "filter", "sort", "tileSet"].forEach(function(key) {
            self[key] = self["gta" + self.v][key]
        })
        self.setUserSettings()
        const url = `data/${self.v}/landmarks.json`
        self.loadJSON([url]).then(function([landmarks]) {
            self.parseLandmarks(landmarks)
            document.title = "GTA " + {4: "IV", 5: "V", 6: "VI"}[self.v] + " Landmarks Map"
            document.querySelector("link[rel='icon']").href = "https://gtadb.org/images/icon" + self.v + ".png"
            self.updateGameElement()
            self.maps.set({
                currentLandmarks: self.currentLandmarks,
                googlemaps: self.googlemaps,
                gta4: self.gta4,
                gta5: self.gta5,
                gta6: self.gta6,
                landmarks: self.landmarks,
                mapMode: self.mapMode,
                selected: self.l,
                tileOverlays: self.tileOverlays,
                tileSet: self.tileSet,
                v: self.v,
                x: self.x,
                y: self.y,
                z: self.z,
            })
            self.renderList()
            self.targetX = self.x
            self.targetY = self.y
            self.targetZ = self.z
            self.setHash()
        })
    }

    self.setMapMode = function(mapMode) {
        self.mapMode = mapMode
        self.setUserSettings()
        self.maps.set({
            mapMode: self.mapMode,
            selected: self.l,
        })
        self.updateAddItemButton()
    }

    self.setMapType = function(mapType) {
        self.googlemaps.mapType = mapType
        self.setUserSettings()
        self.maps.set({
            mapType: self.googlemaps.mapType,
        })
    }

    self.setTheme = function() {
        self.themes.forEach(function(theme) {
            document.body.classList.remove(theme)
        })
        if (!["light", "dark"].includes(self.theme)) {
            document.body.classList.add("light")
        }
        document.body.classList.add(self.theme)
    }

    self.startEditing = function() {
        self.editing = true
        document.body.classList.add("editing")
        self.maps.set({editing: true})
        self.renderItem()
    }

    self.stopEditing = function() {
        self.editing = false
        document.body.classList.remove("editing")
        self.maps.set({editing: false})
        self.renderItem()
    }

    self.toggleUI = function() {
        self.ui = !self.ui
        if (!self.ui) {
            self.setFocus("map")
        }
        if (self.l) {
            self.itemPanel.style.display = self.ui ? "block" : "none"
            self.coordinatesPanel.style.display = self.ui ? "block" : "none"
        }
        document.body.classList[self.ui ? "remove" : "add"]("hidden")
    }

    // Updates /////////////////////////////////////////////////////////////////////////////////////

    self.updateCoordinatesElement = function() {
        if (!self.coordinatesElement) {
            return
        }
        self.coordinatesElement.classList[
            self.coordinates[2] === false || self.coordinates[2] === null ? "add" : "remove"
        ]("light")
        const values = Number.isFinite(self.coordinates[2]) ? self.coordinates : self.coordinates.slice(0, 2)
        self.coordinatesElement.innerHTML = self.formatCoordinates(values, 1) + " &nbsp; " + self.plusCode
            + (self.coordinates[2] === false ? " &nbsp; loading elevation data" : "")
    }

    self.updateGameElement = function() {
        // self.gameIcon.style.backgroundColor = self.gameColors[self.v]
        // self.gameIcon.innerText = {4: "IV", 5: "V", 6: "VI"}[self.v]
        self.gameElement.value = self.v
    }

    self.updateModeButton = function() {
        if (!self.modeButton) {
            return
        }
        self.modeButton.set({text: self.mapMode == "gta" ? "GOOGLE MAPS" : "GAME MAP"})
    }

    self.updateDimensionButton = function() {
        if (!self.dimensionButton) {
            return
        }
        self.dimensionButton.element.style.display = self.mapMode == "gta" ? "block" : "none"
        self.dimensionButton.set({text: self.dimension == "2d" ? "3D" : "2D"})
    }

    self.updateAddItemButton = function() {
        if (!self.addItemButton) {
            return
        }
        self.addItemButton.element.style.display = (
            self.sessionId && self.mapMode == "gta" && self.dimension == "2d"
        ) ? "block" : "none"
    }

    self.updateRemoveItemButton = function() {
        if (!self.removeItemButton) {
            return
        }
        self.removeItemButton.element.style.display = (
            self.sessionId && self.l
        ) ? "block" : "none"
    }

    self.updateSettingsPanel = function() {
        if (!self.settingsPanel) {
            return
        }
        self.changePasswordForm.setValue(0, self.username)
        self.logoutForm.setValue(0, self.username)
        self.settingsPanel.set({
            elements: self.sessionId ? {
                "Appearance": self.appearanceElement,
                "Map Tiles": self.mapSettingsElement,
                "Change Password": self.changePasswordForm.element,
                "Logout": self.logoutForm.element,
            } : {
                "Appearance": self.appearanceElement,
                "Map Tiles": self.mapSettingsElement,
                "Create Account": self.createAccountForm.element,
                "Login": self.loginForm.element,
            },
            selected: 3
        })
    }

    self.updateUserIcon = function() {
        if (!self.userIcon) {
            setTimeout(function() {
                self.updateUserIcon()
            }, 100) // FIXME!
            return
        }
        self.userIcon.style.backgroundColor = "#" + self.profileColor
        self.userIcon.innerText = self.username[0]
        self.userIcon.title = self.sessionId ? `USER: ${self.username}` : ""
    }

    // User ////////////////////////////////////////////////////////////////////////////////////////

    self.getUserSettings = function() {
        let data = localStorage.getItem("map.gtadb.org")
        let user
        if (!data) {
            user = self.defaults
        } else {
            user = self.checkUserSettings(JSON.parse(localStorage.getItem("map.gtadb.org")).user)
        }
        Object.entries(user).forEach(function([key ,value]) {
            self[key] = value
        })
        Object.entries(user["gta" + self.v]).forEach(function([key, value]) {
            self[key] = value
        })
        self.targetX = self.x
        self.targetY = self.y
        self.targetZ = self.z
    }

    self.setUserSettings = function() {
        const key = `gta${self.v}` 
        self[key] = {
            x: self.x,
            y: self.y,
            z: self.z,
            l: self.l,
            find: self.find,
            filter: self.filter,
            sort: self.sort,
            tileSet: self.tileSet
        }
        localStorage.setItem("map.gtadb.org", JSON.stringify({"user": {
            v: self.v,
            gta4: self.gta4,
            gta5: self.gta5,
            gta6: self.gta6,
            googlemaps: self.googlemaps,
            mapMode: self.mapMode,
            dimension: self.dimension,
            profileColor: self.profileColor,
            sessionId: self.sessionId,
            theme: self.theme,
            colorScheme: self.colorScheme,
            markerStyle: self.markerStyle,
            tileOverlays: self.tileOverlays,
            username: self.username
        }}))
        if (self.mapModeSelect) {
            self.mapModeSelect.value = self.mapMode
            self.mapDimensionSelect.value = self.dimension
            self.mapTypeSelect.value = self.googlemaps.mapType
            self.tileSetVSelect.value = self.gta5.tileSet
            self.tileSetVISelect.value = self.gta6.tileSet
            self.tileOverlaysSelect.value = self.tileOverlays
        }
    }

    self.checkUserSettings = function(v) {
        ;["gta4", "gta5", "gta6", "googlemaps"].forEach(function(key) {
            if (!(key in v)) {
                v[key] = {}
            }
        })
        let checked = {}
        checked.v = self.vs.includes(v.v) ? v.v : self.defaults.v
        ;["gta4", "gta5", "gta6"].forEach(function(gta) { // fixme: loop over self.vs
            let key = gta[gta.length - 1]
            checked[gta] = {
                x: isNaN(v[gta].x) ? 0 : self.clamp(v[gta].x, self.minX, self.maxX),
                y: isNaN(v[gta].y) ? 0 : self.clamp(v[gta].y, self.minY, self.maxY),
                z: isNaN(v[gta].z) ? 0 : self.clamp(v[gta].z, self.minZ, self.maxZ),
                l: v[gta].l, // FIXME: v[gta].l in self.landmarksData[key] ? v[gta].l : self.defaults[gta].l,
                find: v[gta].find,
                filter: self.filterOptions[v[gta].filter] ? v[gta].filter : self.defaults[gta].filter,
                sort: self.sortOptions[v[gta].sort] ? v[gta].sort : self.defaults[gta].sort,
                tileSet: self.defaults[gta].tileSets.includes(v[gta].tileSet) ? v[gta].tileSet : self.defaults[gta].tileSet
            }
        })
        checked.googlemaps = {
            lat: isNaN(v.googlemaps.lat) ? self.defaults.googlemaps.lat : self.clamp(v.googlemaps.lat, -90, 90),
            lng: isNaN(v.googlemaps.lng) ? self.defaults.googlemaps.lng : self.clamp(v.googlemaps.lng, -180, 180),
            zoom: isNaN(v.googlemaps.zoom) ? self.defaults.googlemaps.zoom : self.clamp(parseInt(v.googlemaps.zoom), 0, 24),
            mapType: self.googlemaps.mapTypes.includes(v.googlemaps.mapType) ? v.googlemaps.mapType : self.defaults.googlemaps.mapType,
        }
        checked.mapMode = self.mapModes.includes(v.mapMode) ? v.mapMode : self.defaults.mapMode
        checked.dimension = self.dimensions.includes(v.dimension) ? v.dimension : self.defaults.dimension
        checked.profileColor = /^[0-9A-Fa-f]{6}$/.test(v.profileColor) ? v.profileColor : self.defaults.profileColor
        checked.sessionId = v.sessionId || ""
        checked.theme = self.themes.includes(v.theme) ? v.theme : self.defaults.theme
        checked.colorScheme = self.colorSchemes.includes(v.colorScheme) ? v.colorScheme : self.defaults.colorScheme
        checked.markerStyle = self.markerStyles.includes(v.markerStyle) ? v.markerStyle : self.defaults.markerStyle
        checked.tileOverlays = v.tileOverlays ? 1 : 0
        checked.username = v.username || ""
        return checked
    }

    self.onLogin = function(username, sessionId, profileColor) {
        document.body.classList.add("auth")
        self.username = username
        self.sessionId = sessionId
        self.profileColor = profileColor
        self.setUserSettings()
        self.updateSettingsPanel()
        self.updateUserIcon()
        // FIXME: shouldn't be necessary
        if (self.l && self.removeItemButton) {
            self.removeItemButton.element.style.display = "block"
        }
    }

    self.onLogout = function() {
        document.body.classList.remove("auth")
        self.clipboard = null
        self.sessionId = ""
        self.setUserSettings()
        self.updateSettingsPanel()
        self.updateUserIcon()
        if (self.editing) {
            self.stopEditing()
        }
        // FIXME: shouldn't be necessary
        if (self.removeItemButton) {
            self.removeItemButton.element.style.display = "none"
        }
    }

    // Utilities ///////////////////////////////////////////////////////////////////////////////////

    self.clamp = function(n, min, max) {
        return Math.min(Math.max(n, min), max)
    }

    self.formatAddress = function(address) {
        address = address || "?"
        if (!"0123456789?".includes(address[0])) {
            const parts = address.split(", ")
            const comma = parts.length == 1 ? "" : ", "
            return `<span style="font-weight: bold">${parts[0]}</span>${comma}${parts.slice(1).join(", ")}`
        }
        return address
    }

    self.formatCoordinates = function(coordinates, decimals) {
        return coordinates ? coordinates.map(function(value) {
            return value.toFixed(decimals)
        }).join(", ") : "?"
    }

    self.formatDate = function(timestamp) {
        // return new Date(timestamp * 1000).toISOString().slice(0, -5).replace("T", " ") + " UTC"
        return new Date(timestamp * 1000).toLocaleString('sv-SE', {hour12: false})
    }

    self.getAddressSortString = function(address, mode) {
        let parts = address.replace(/\?/g, "ZZZ").split(", ")
        parts.forEach(function(part, p) {
            part = part.replace(/\d+/g, function(digits) {
                return digits.length < 16 ? digits.padStart(16, "0") : digits
            })
            let words = part.split(" ")
            if (/^\d+$/.test(words[0])) {
                words = words.slice(1).concat(words[0])
            }
            parts[p] = words.join(" ")
        })
        if (mode == "address") {
            parts = parts.reverse()
        }
        // newline since we want "Ambrosia" before "Ambrosia County"
        return parts.join("\n")
    }

    self.getAvailableTileSets = function() {
        return self.defaults.gta6.tileSets.filter(function(tileSet) {
            return self.sessionId || tileSet != "satellite,1"
        })
    }

    self.getIdSortString = function(id) {
        return "0".repeat(10 - id.length) + id.slice(1)
    }

    self.getLandmarkTitle = function(landmark) {
        return (
            landmark.igAddress.split(", ")[0] || "?"
        ) + "\n" + (
            landmark.rlAddress.split(", ")[0] || "?"
        )
    }

    self.getVisibleTags = function(landmark) {
        return self.sessionId ? landmark.tags : landmark.tags.filter(function(tag) {
            return !/^\/\//.test(tag) && !/^L\d+$/i.test(tag)
        })
    }

    self.hasSpecialTag = function(landmark) {
        return landmark.tags.some(function(tag) {
            return /^L\d+$/i.test(tag)
        })
    }

    self.hasStreetName = function(address) {
        return /\s(?:Ave|Blvd|Ct|Dr|Hwy|Ln|Pkwy|Pl|Rd|St|Way),/g.test(address)
    } 

    self.loadJSON = async function(urls) {
        const fetchURL = async function(url) {
            const req = await fetch(url, {cache: "no-cache"})
            if (!req.ok) {
                throw new Error(req.status)
            }
            return await req.json()
        }
        return await Promise.all(urls.map(fetchURL))
    }

    self.panGooglemaps = function(id) {
        if (self.landmarksById[id] && self.landmarksById[id].rlCoordinates) {
            self.maps.panGooglemaps(
                self.landmarksById[id].rlCoordinates[0],
                self.landmarksById[id].rlCoordinates[1]
            )
        }
    }

    that._debug = function() {
        return self
    }

    return self.init()

}

gtadb.map = gtadb.Map()
