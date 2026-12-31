/** Where in the shared areas something can be. Each becomes a real place in the society's own towers. */
export type Spot = 'lobby' | 'lift' | 'stairs' | 'basement' | 'club' | 'garden' | 'play' | 'gate' | 'pump' | 'terrace' | 'pool' | 'parking'

export interface Trouble {
  category: string
  sub: string
  /** How common it is beside the others. */
  weight: number
  /** Left out when it happens inside a flat. */
  spots?: Spot[]
  /** How long the work takes. */
  mins: [number, number]
  says: [title: string, detail?: string][]
  fixes: string[]
  /** What the store hands out for it. */
  parts?: string[]
}

export const TROUBLES: Trouble[] = [
  // ── Inside the flat ────────────────────────────────────────────────
  { category: 'electrical', sub: 'sparking', weight: 2, mins: [25, 45], says: [['Sparks from the kitchen socket', 'It happened when we plugged in the mixer. We have switched off the mains.'], ['Burning smell from the switchboard', 'In the living room, near the sofa.']], fixes: ['The burnt wire is cut back and a new 16 amp socket is fitted. Tested with the mixer.', 'A loose neutral was heating up. Tightened it, cleaned the board and tested every switch.'], parts: ['socket', 'wire'] },
  { category: 'electrical', sub: 'no_power', weight: 4, mins: [15, 50], says: [['No power in half the flat', 'Both bedrooms are dark. The kitchen is fine.'], ['The power trips again and again', 'It goes off within a minute of switching on.']], fixes: ['The geyser was earthing and tripping the line. It is off the circuit now and the rest is working.', 'Replaced a tired MCB. Everything is back and holding.'], parts: ['mcb'] },
  { category: 'electrical', sub: 'switch', weight: 9, mins: [15, 35], says: [['Bedroom switch does not work'], ['Loose socket in the living room', 'The plug falls out by itself.'], ['MCB trips when the oven is on']], fixes: ['Replaced the switch and checked the wires behind it.', 'New socket fitted. It holds the plug firmly now.', 'The oven is on its own line now, with a 32 amp MCB.'], parts: ['switch', 'socket', 'mcb'] },
  { category: 'electrical', sub: 'light', weight: 8, mins: [10, 25], says: [['Tube light flickers in the study'], ['Balcony light is not working'], ['Kitchen light went off last night']], fixes: ['Fitted a new LED batten.', 'The holder was loose. Changed the bulb and the holder.'], parts: ['led', 'bulb'] },
  { category: 'electrical', sub: 'fan', weight: 8, mins: [20, 40], says: [['Ceiling fan makes a noise', 'A clicking sound at full speed.'], ['Fan runs very slowly'], ['Exhaust fan does not start']], fixes: ['Changed the capacitor and tightened the blades. It runs quietly.', 'Cleaned and oiled it. The speed is back to normal.'], parts: ['capacitor'] },
  { category: 'electrical', sub: 'geyser', weight: 5, mins: [30, 60], says: [['Geyser is not heating'], ['Geyser trips the power', 'Only the one in the master bathroom.']], fixes: ['Replaced the thermostat. Hot water in twelve minutes.', 'The heating coil had scaled up. Cleaned it and tested for leaks.'], parts: ['thermostat'] },
  { category: 'electrical', sub: 'bell', weight: 3, mins: [10, 25], says: [['Doorbell does not ring'], ['Intercom has no sound', 'We can hear the guard, he cannot hear us.']], fixes: ['Changed the bell push.', 'A wire had come off behind the handset. Fixed and tested with the gate.'], parts: ['switch'] },
  { category: 'plumbing', sub: 'burst', weight: 1, mins: [35, 60], says: [['Pipe has burst in the utility area', 'Water is spreading to the kitchen. We have closed the main valve.']], fixes: ['Cut out the cracked piece and joined a new one. Pressure tested for ten minutes.'], parts: ['pipe'] },
  { category: 'plumbing', sub: 'no_water', weight: 3, mins: [20, 45], says: [['No water in the kitchen since morning'], ['No water in one bathroom']], fixes: ['Air was locked in the line. Bled it from the terrace and the flow is normal.', 'The inlet valve was stuck shut. Replaced it.'], parts: ['valve'] },
  { category: 'plumbing', sub: 'blocked', weight: 8, mins: [25, 55], says: [['Kitchen sink is blocked'], ['Bathroom drain is backing up', 'It smells as well.'], ['Toilet is blocked in the guest bathroom']], fixes: ['Cleared the trap and ran the machine through the line. Draining freely.', 'Hair and soap had blocked the trap. Cleaned it and fitted a new cover.'] },
  { category: 'plumbing', sub: 'leak', weight: 12, mins: [20, 45], says: [['Tap dripping in the guest bathroom'], ['Leak under the wash basin', 'We keep a bucket there. It fills in a day.'], ['Shower arm is leaking'], ['Water dripping from the geyser inlet']], fixes: ['Changed the washer and tightened the joint. No drip after ten minutes.', 'The waste pipe had cracked. New one fitted and sealed.', 'Replaced the angle valve.'], parts: ['washer', 'waste', 'valve', 'tape', 'cartridge'] },
  { category: 'plumbing', sub: 'flush', weight: 7, mins: [20, 40], says: [['Flush keeps running', 'We can hear it all night.'], ['Flush tank does not fill']], fixes: ['Fitted a new flush valve kit. It stops as it should.', 'Adjusted the float and cleaned the inlet filter.'], parts: ['flushkit'] },
  { category: 'plumbing', sub: 'fitting', weight: 5, mins: [30, 60], says: [['Fit a new kitchen tap', 'We have bought the tap.'], ['Fit a health faucet in the guest bathroom']], fixes: ['Fitted it and checked for leaks.', 'Done. The old one is with the family.'], parts: ['faucet', 'tape'] },
  { category: 'carpentry', sub: 'lock', weight: 4, mins: [25, 50], says: [['Main door lock is jammed', 'The key turns but it does not open from outside.'], ['Bedroom door handle came off']], fixes: ['Replaced the mortise lock. Three new keys handed to the family.', 'New handle fitted with longer screws.'], parts: ['lock', 'handle'] },
  { category: 'carpentry', sub: 'door', weight: 6, mins: [30, 55], says: [['Balcony door does not slide'], ['Bedroom door scrapes the floor'], ['Window does not shut properly']], fixes: ['Changed the rollers and cleaned the track. It slides with one finger.', 'Planed the bottom edge and re-hung the door.'], parts: ['roller'] },
  { category: 'carpentry', sub: 'cabinet', weight: 5, mins: [20, 45], says: [['Kitchen cabinet door is hanging'], ['Drawer has come off its rail']], fixes: ['Two new hinges, and the door is level again.', 'Fixed the rail and tested it with weight.'], parts: ['hinge'] },
  { category: 'carpentry', sub: 'glass', weight: 1, mins: [40, 70], says: [['Window pane has cracked', 'A cricket ball. Nobody is hurt.']], fixes: ['New toughened pane fitted and sealed.'] },
  { category: 'civil', sub: 'seepage', weight: 5, mins: [60, 150], says: [['Damp patch on the bedroom ceiling'], ['Paint is bubbling beside the bathroom', 'It has grown since last month.']], fixes: ['Opened the joint above, sealed it and dried the wall. Repainted the patch.', 'The bathroom upstairs needed new grouting. Done, and the wall is dry.'], parts: ['sealant'] },
  { category: 'civil', sub: 'tiles', weight: 3, mins: [50, 100], says: [['Two loose tiles in the bathroom'], ['Kitchen tile has cracked']], fixes: ['Lifted, relaid and grouted. Please keep it dry for a day.'], parts: ['cement'] },
  { category: 'civil', sub: 'paint', weight: 3, mins: [60, 140], says: [['Paint peeling in the balcony']], fixes: ['Scraped, primed and painted two coats.'], parts: ['paint'] },
  { category: 'pest', sub: 'cockroach', weight: 5, mins: [30, 50], says: [['Cockroaches in the kitchen'], ['Ants coming from the window frame']], fixes: ['Gel put in the kitchen and bathrooms. Please do not mop near the skirting for two days.'] },
  { category: 'pest', sub: 'termite', weight: 2, mins: [60, 120], says: [['Termites in the door frame']], fixes: ['Drilled and treated the frame. I will check again in two weeks.'] },
  { category: 'other', sub: 'other', weight: 3, mins: [15, 40], says: [['Need a ladder and a hand to take down a curtain rod'], ['Clothes drying line has snapped']], fixes: ['Done. Took ten minutes.', 'New wire put up and tested.'] },

  // ── Shared areas ───────────────────────────────────────────────────
  { category: 'lift', sub: 'trapped', weight: 1, spots: ['lift'], mins: [12, 25], says: [['Two people are stuck in the lift', 'Between the third and the fourth floor. They are calm.']], fixes: ['Everyone is out and well. The door sensor was dirty. Cleaned it and ran the lift ten times.'] },
  { category: 'lift', sub: 'stopped', weight: 4, spots: ['lift'], mins: [40, 100], says: [['Lift has stopped on the ground floor'], ['Lift doors will not close']], fixes: ['A door contact had come loose. Fixed, and it has run for half an hour without a fault.', 'Reset the drive after the power cut. Working normally.'] },
  { category: 'lift', sub: 'noise', weight: 3, spots: ['lift'], mins: [30, 60], says: [['Lift jerks when it stops'], ['Grinding noise from the lift']], fixes: ['Greased the guide rails and set the levelling.'] },
  { category: 'lift', sub: 'panel', weight: 4, spots: ['lift'], mins: [15, 35], says: [['Lift fan is not working'], ['Lift button for the top floor does not light up']], fixes: ['Changed the button.', 'New fan fitted.'], parts: ['bulb'] },
  { category: 'cleaning', sub: 'garbage', weight: 6, spots: ['stairs', 'lobby'], mins: [10, 25], says: [['Garbage was not picked up today'], ['Garbage bags lying near the stairs']], fixes: ['Picked up and the floor is washed. The morning round will start from this floor tomorrow.'], parts: ['bags'] },
  { category: 'cleaning', sub: 'lobby', weight: 6, spots: ['lobby', 'stairs'], mins: [15, 35], says: [['Lobby floor is muddy'], ['Stairs have not been swept']], fixes: ['Mopped twice, and the door mat is changed.', 'Swept and mopped from the terrace down.'], parts: ['cleaner'] },
  { category: 'cleaning', sub: 'basement', weight: 3, spots: ['basement'], mins: [30, 70], says: [['Oil on the basement floor', 'Near the ramp. A scooter nearly slipped.']], fixes: ['Scrubbed with degreaser and washed down.'], parts: ['cleaner'] },
  { category: 'cleaning', sub: 'spill', weight: 2, spots: ['lobby', 'lift'], mins: [8, 20], says: [['Broken glass in the lobby']], fixes: ['Swept, vacuumed and checked with a torch.'] },
  { category: 'common_power', sub: 'dark', weight: 7, spots: ['stairs', 'basement', 'parking', 'garden'], mins: [15, 40], says: [['Lights are off in one corner'], ['Path light is not working'], ['Staircase light is out on two floors']], fixes: ['Two new LED battens fitted.', 'The timer was wrong after the power cut. Set it again.'], parts: ['led', 'bulb'] },
  { category: 'common_power', sub: 'backup', weight: 2, spots: ['lobby', 'pump'], mins: [25, 60], says: [['Lift did not come on with the generator'], ['No backup power in the lobby']], fixes: ['The changeover switch was stuck. Freed it and tested with a real cut.'] },
  { category: 'common_power', sub: 'wires', weight: 1, spots: ['basement', 'garden'], mins: [15, 35], says: [['Open wires hanging at child height']], fixes: ['Power cut at once, wires jointed inside a box, and the box fixed high up.'], parts: ['wire'] },
  { category: 'water', sub: 'tower_dry', weight: 2, spots: ['terrace', 'pump'], mins: [30, 70], says: [['No water in the whole tower']], fixes: ['The transfer pump had tripped. Reset it and filled the tank. Water is back on all floors.'] },
  { category: 'water', sub: 'dirty', weight: 2, spots: ['pump', 'terrace'], mins: [40, 90], says: [['Water looks yellow since morning']], fixes: ['Flushed the line and washed the filter. Tested clear at three flats.'], parts: ['chlorine'] },
  { category: 'water', sub: 'pressure', weight: 3, spots: ['pump', 'terrace'], mins: [30, 60], says: [['Low pressure on the top floors']], fixes: ['Set the pressure valve from 1.6 to 2.4 bar.'], parts: ['packing'] },
  { category: 'garden', sub: 'play', weight: 3, spots: ['play'], mins: [30, 60], says: [['Swing chain is broken'], ['Slide has a sharp edge']], fixes: ['New chain and hooks fitted. Tested with my own weight.', 'Filed and covered the edge.'] },
  { category: 'garden', sub: 'tree', weight: 3, spots: ['garden', 'parking'], mins: [30, 80], says: [['A branch is touching the cars'], ['Bushes have grown over the path']], fixes: ['Cut back and the branches are cleared away.'] },
  { category: 'garden', sub: 'lawn', weight: 2, spots: ['garden'], mins: [40, 90], says: [['Sprinkler floods the path every morning']], fixes: ['Changed the head and set the timer to five minutes.'] },
  { category: 'pest', sub: 'mosquito', weight: 2, spots: ['garden', 'basement'], mins: [30, 60], says: [['Mosquitoes near the pond in the evening']], fixes: ['Fogged the garden and cleared standing water. Next round on Friday.'] },
  { category: 'security', sub: 'camera', weight: 2, spots: ['gate', 'parking', 'lobby'], mins: [20, 50], says: [['Camera at the ramp shows a black picture'], ['Boom barrier does not lift fully']], fixes: ['Cleaned the connector and turned the camera back into place.', 'Adjusted the limit switch. It opens fully now.'] },
  { category: 'security', sub: 'wrong_parking', weight: 3, spots: ['parking', 'basement'], mins: [10, 25], says: [['Somebody has parked in my slot', 'A white hatchback. It has no sticker.']], fixes: ['Found the owner through the number plate. The car has been moved and they have a visitor slot now.'] },
  { category: 'civil', sub: 'tiles', weight: 2, spots: ['pool', 'club', 'lobby'], mins: [40, 90], says: [['Broken tile near the pool steps', 'Somebody could cut their foot.']], fixes: ['Replaced the tile and smoothed the edge. Please keep off it until evening.'], parts: ['cement'] },
]

// ── The store ────────────────────────────────────────────────────────
export interface StoreItem {
  key: string
  name: string
  category: string
  unit: string
  pricePaise: number
  /** On the shelf now, and the level at which to buy more. Two of them have run low. */
  qty: number
  reorderAt: number
}
const item = (key: string, name: string, category: string, unit: string, price: number, qty: number, reorderAt: number): StoreItem => ({ key, name, category, unit, pricePaise: price * 100, qty, reorderAt })

export const STORE: StoreItem[] = [
  item('washer', 'Tap washer set', 'plumbing', 'pc', 25, 34, 12),
  item('waste', 'Basin waste pipe', 'plumbing', 'pc', 140, 9, 4),
  item('valve', 'Angle valve, half inch', 'plumbing', 'pc', 320, 11, 5),
  item('flushkit', 'Flush valve kit', 'plumbing', 'pc', 380, 6, 3),
  item('faucet', 'Health faucet', 'plumbing', 'pc', 450, 5, 2),
  item('tape', 'Thread seal tape', 'plumbing', 'roll', 20, 40, 15),
  item('pipe', 'Water pipe, three quarter inch', 'plumbing', 'metre', 95, 28, 10),
  item('cartridge', 'Mixer cartridge, 35 mm', 'plumbing', 'pc', 520, 0, 2),
  item('switch', 'Switch, 6 amp', 'electrical', 'pc', 55, 42, 15),
  item('socket', 'Socket, 16 amp', 'electrical', 'pc', 160, 18, 8),
  item('mcb', 'MCB, 32 amp', 'electrical', 'pc', 290, 10, 4),
  item('led', 'LED batten, 20 watt', 'electrical', 'pc', 260, 22, 10),
  item('bulb', 'LED bulb, 9 watt', 'electrical', 'pc', 90, 5, 12),
  item('capacitor', 'Fan capacitor', 'electrical', 'pc', 70, 16, 6),
  item('thermostat', 'Geyser thermostat', 'electrical', 'pc', 340, 5, 2),
  item('wire', 'Copper wire, 2.5 sq mm', 'electrical', 'metre', 38, 85, 30),
  item('lock', 'Mortise lock', 'carpentry', 'pc', 980, 4, 2),
  item('handle', 'Door handle', 'carpentry', 'pc', 360, 6, 3),
  item('roller', 'Sliding door roller', 'carpentry', 'pc', 210, 8, 4),
  item('hinge', 'Cupboard hinge', 'carpentry', 'pc', 85, 26, 10),
  item('sealant', 'Waterproof sealant', 'civil', 'tube', 310, 7, 3),
  item('cement', 'White cement', 'civil', 'kg', 45, 18, 8),
  item('paint', 'Interior paint, white', 'civil', 'litre', 290, 12, 5),
  item('cleaner', 'Floor cleaner', 'cleaning', 'litre', 110, 38, 15),
  item('bags', 'Garbage bags, large', 'cleaning', 'pack', 180, 21, 8),
  item('chlorine', 'Chlorine tablets', 'plant', 'kg', 240, 14, 6),
  item('packing', 'Pump gland packing', 'plant', 'pc', 260, 6, 3),
  item('coolant', 'Generator coolant', 'plant', 'litre', 320, 9, 4),
]
