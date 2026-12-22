// Placeholder: every battle is won at once.
export class BattleStage { constructor(game) { this.game = game; this.active = false; } update() {} async fight() { return { outcome: 'win' }; } }
