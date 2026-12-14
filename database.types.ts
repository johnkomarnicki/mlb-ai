export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      nbaGamePredictions: {
        Row: {
          gameId: number
          season: number
          gameDate: string
          startTime: string | null
          neutral: boolean
          notes: string | null
          venue: string | null
          venueCity: string | null
          homeId: number
          homeName: string
          homeShort: string | null
          homeAbbr: string | null
          homeLogo: string | null
          homeRecord: string | null
          awayId: number
          awayName: string
          awayShort: string | null
          awayAbbr: string | null
          awayLogo: string | null
          awayRecord: string | null
          projHomeScore: number
          projAwayScore: number
          projSpread: number
          projTotal: number
          possessions: number | null
          homeWinProb: number
          projectedWinner: string | null
          projectedWinnerProb: number | null
          otProb: number | null
          homeBy10Prob: number | null
          awayBy10Prob: number | null
          marginLow: number | null
          marginHigh: number | null
          totalLow: number | null
          totalHigh: number | null
          homeRest: number | null
          awayRest: number | null
          homeLineup: number | null
          awayLineup: number | null
          homeNet: number | null
          homeOff: number | null
          homeDef: number | null
          homePace: number | null
          homeRank: number | null
          awayNet: number | null
          awayOff: number | null
          awayDef: number | null
          awayPace: number | null
          awayRank: number | null
          homeOut: Json | null
          awayOut: Json | null
          marketSpread: number | null
          marketTotal: number | null
          homeMl: number | null
          awayMl: number | null
          marketHomeWinProb: number | null
          homeCoverProb: number | null
          overProb: number | null
          factors: Json | null
          modelVersion: string | null
          actualHomeScore: number | null
          actualAwayScore: number | null
          winnerCorrect: boolean | null
          marginError: number | null
          totalError: number | null
          marketMarginError: number | null
          evaluatedAt: string | null
          createdAt: string
          updatedAt: string
        }
        Insert: {
          gameId: number
          season: number
          gameDate: string
          startTime?: string | null
          neutral?: boolean
          notes?: string | null
          venue?: string | null
          venueCity?: string | null
          homeId: number
          homeName: string
          homeShort?: string | null
          homeAbbr?: string | null
          homeLogo?: string | null
          homeRecord?: string | null
          awayId: number
          awayName: string
          awayShort?: string | null
          awayAbbr?: string | null
          awayLogo?: string | null
          awayRecord?: string | null
          projHomeScore: number
          projAwayScore: number
          projSpread: number
          projTotal: number
          possessions?: number | null
          homeWinProb: number
          projectedWinner?: string | null
          projectedWinnerProb?: number | null
          otProb?: number | null
          homeBy10Prob?: number | null
          awayBy10Prob?: number | null
          marginLow?: number | null
          marginHigh?: number | null
          totalLow?: number | null
          totalHigh?: number | null
          homeRest?: number | null
          awayRest?: number | null
          homeLineup?: number | null
          awayLineup?: number | null
          homeNet?: number | null
          homeOff?: number | null
          homeDef?: number | null
          homePace?: number | null
          homeRank?: number | null
          awayNet?: number | null
          awayOff?: number | null
          awayDef?: number | null
          awayPace?: number | null
          awayRank?: number | null
          homeOut?: Json | null
          awayOut?: Json | null
          marketSpread?: number | null
          marketTotal?: number | null
          homeMl?: number | null
          awayMl?: number | null
          marketHomeWinProb?: number | null
          homeCoverProb?: number | null
          overProb?: number | null
          factors?: Json | null
          modelVersion?: string | null
          actualHomeScore?: number | null
          actualAwayScore?: number | null
          winnerCorrect?: boolean | null
          marginError?: number | null
          totalError?: number | null
          marketMarginError?: number | null
          evaluatedAt?: string | null
          createdAt?: string
          updatedAt?: string
        }
        Update: {
          gameId?: number
          season?: number
          gameDate?: string
          startTime?: string | null
          neutral?: boolean
          notes?: string | null
          venue?: string | null
          venueCity?: string | null
          homeId?: number
          homeName?: string
          homeShort?: string | null
          homeAbbr?: string | null
          homeLogo?: string | null
          homeRecord?: string | null
          awayId?: number
          awayName?: string
          awayShort?: string | null
          awayAbbr?: string | null
          awayLogo?: string | null
          awayRecord?: string | null
          projHomeScore?: number
          projAwayScore?: number
          projSpread?: number
          projTotal?: number
          possessions?: number | null
          homeWinProb?: number
          projectedWinner?: string | null
          projectedWinnerProb?: number | null
          otProb?: number | null
          homeBy10Prob?: number | null
          awayBy10Prob?: number | null
          marginLow?: number | null
          marginHigh?: number | null
          totalLow?: number | null
          totalHigh?: number | null
          homeRest?: number | null
          awayRest?: number | null
          homeLineup?: number | null
          awayLineup?: number | null
          homeNet?: number | null
          homeOff?: number | null
          homeDef?: number | null
          homePace?: number | null
          homeRank?: number | null
          awayNet?: number | null
          awayOff?: number | null
          awayDef?: number | null
          awayPace?: number | null
          awayRank?: number | null
          homeOut?: Json | null
          awayOut?: Json | null
          marketSpread?: number | null
          marketTotal?: number | null
          homeMl?: number | null
          awayMl?: number | null
          marketHomeWinProb?: number | null
          homeCoverProb?: number | null
          overProb?: number | null
          factors?: Json | null
          modelVersion?: string | null
          actualHomeScore?: number | null
          actualAwayScore?: number | null
          winnerCorrect?: boolean | null
          marginError?: number | null
          totalError?: number | null
          marketMarginError?: number | null
          evaluatedAt?: string | null
          createdAt?: string
          updatedAt?: string
        }
        Relationships: []
      }
      nbaModelRuns: {
        Row: {
          id: number
          season: number | null
          gameDate: string | null
          status: string
          summary: Json | null
          error: string | null
          startedAt: string
          finishedAt: string | null
        }
        Insert: {
          id?: number
          season?: number | null
          gameDate?: string | null
          status?: string
          summary?: Json | null
          error?: string | null
          startedAt?: string
          finishedAt?: string | null
        }
        Update: {
          id?: number
          season?: number | null
          gameDate?: string | null
          status?: string
          summary?: Json | null
          error?: string | null
          startedAt?: string
          finishedAt?: string | null
        }
        Relationships: []
      }
      nbaPlayerProps: {
        Row: {
          id: string
          gameId: number
          season: number
          gameDate: string
          athleteId: number
          playerName: string
          teamId: number | null
          teamAbbr: string | null
          oppAbbr: string | null
          position: string | null
          headshot: string | null
          stat: string
          projection: number
          median: number | null
          minutes: number | null
          gamesPlayed: number | null
          seasonAvg: number | null
          last10: number | null
          line: number | null
          overPrice: number | null
          overBook: string | null
          underPrice: number | null
          underBook: string | null
          bookCount: number | null
          overProb: number | null
          marketOverProb: number | null
          side: string | null
          edge: number | null
          ev: number | null
          isValue: boolean
          injuryStatus: string | null
          modelVersion: string | null
          actual: number | null
          result: string | null
          profitUnits: number | null
          evaluatedAt: string | null
          updatedAt: string
        }
        Insert: {
          id: string
          gameId: number
          season: number
          gameDate: string
          athleteId: number
          playerName: string
          teamId?: number | null
          teamAbbr?: string | null
          oppAbbr?: string | null
          position?: string | null
          headshot?: string | null
          stat: string
          projection: number
          median?: number | null
          minutes?: number | null
          gamesPlayed?: number | null
          seasonAvg?: number | null
          last10?: number | null
          line?: number | null
          overPrice?: number | null
          overBook?: string | null
          underPrice?: number | null
          underBook?: string | null
          bookCount?: number | null
          overProb?: number | null
          marketOverProb?: number | null
          side?: string | null
          edge?: number | null
          ev?: number | null
          isValue?: boolean
          injuryStatus?: string | null
          modelVersion?: string | null
          actual?: number | null
          result?: string | null
          profitUnits?: number | null
          evaluatedAt?: string | null
          updatedAt?: string
        }
        Update: {
          id?: string
          gameId?: number
          season?: number
          gameDate?: string
          athleteId?: number
          playerName?: string
          teamId?: number | null
          teamAbbr?: string | null
          oppAbbr?: string | null
          position?: string | null
          headshot?: string | null
          stat?: string
          projection?: number
          median?: number | null
          minutes?: number | null
          gamesPlayed?: number | null
          seasonAvg?: number | null
          last10?: number | null
          line?: number | null
          overPrice?: number | null
          overBook?: string | null
          underPrice?: number | null
          underBook?: string | null
          bookCount?: number | null
          overProb?: number | null
          marketOverProb?: number | null
          side?: string | null
          edge?: number | null
          ev?: number | null
          isValue?: boolean
          injuryStatus?: string | null
          modelVersion?: string | null
          actual?: number | null
          result?: string | null
          profitUnits?: number | null
          evaluatedAt?: string | null
          updatedAt?: string
        }
        Relationships: []
      }
      nbaTeamRatings: {
        Row: {
          season: number
          teamId: number
          teamName: string
          shortName: string | null
          abbr: string | null
          logo: string | null
          offRating: number
          defRating: number
          netRating: number
          pace: number
          rank: number
          offRank: number | null
          defRank: number | null
          games: number | null
          wins: number | null
          losses: number | null
          asOf: string | null
          updatedAt: string
        }
        Insert: {
          season: number
          teamId: number
          teamName: string
          shortName?: string | null
          abbr?: string | null
          logo?: string | null
          offRating: number
          defRating: number
          netRating: number
          pace: number
          rank: number
          offRank?: number | null
          defRank?: number | null
          games?: number | null
          wins?: number | null
          losses?: number | null
          asOf?: string | null
          updatedAt?: string
        }
        Update: {
          season?: number
          teamId?: number
          teamName?: string
          shortName?: string | null
          abbr?: string | null
          logo?: string | null
          offRating?: number
          defRating?: number
          netRating?: number
          pace?: number
          rank?: number
          offRank?: number | null
          defRank?: number | null
          games?: number | null
          wins?: number | null
          losses?: number | null
          asOf?: string | null
          updatedAt?: string
        }
        Relationships: []
      }
      nflGamePredictions: {
        Row: {
          projectedWinner: string | null
          projectedWinnerProb: number | null
          homeSpreadOdds: number | null
          awaySpreadOdds: number | null
          overOdds: number | null
          underOdds: number | null
          betOptions: Json | null
          bestBetType: string | null
          bestBetSide: string | null
          bestBetLabel: string | null
          bestBetLine: number | null
          bestBetOdds: number | null
          bestBetBook: string | null
          bestBetModelProb: number | null
          bestBetMarketProb: number | null
          bestBetEv: number | null
          bestBetEdge: number | null
          bestBetResult: string | null
          actualAwayScore: number | null
          actualHomeScore: number | null
          awayMl: number | null
          awayMlBook: string | null
          awayQb: string | null
          awayRating: Json | null
          awayTeam: string
          blendedHomeProb: number
          confidence: number | null
          createdAt: string
          driveProbs: Json | null
          edge: number | null
          ev: number | null
          evaluatedAt: string | null
          factors: Json | null
          favoriteCorrect: boolean | null
          gameId: string
          gameday: string
          gametime: string | null
          grade: number | null
          homeCoverProb: number | null
          homeMl: number | null
          homeMlBook: string | null
          homeQb: string | null
          homeRating: Json | null
          homeTeam: string
          kelly: number | null
          marginBuckets: Json | null
          marginStd: number | null
          marketHomeProb: number | null
          marketSpread: number | null
          marketTotal: number | null
          modelVersion: string | null
          overProb: number | null
          pickBlendedProb: number
          pickBook: string | null
          pickCorrect: boolean | null
          pickFairOdds: number | null
          pickIsHome: boolean
          pickMarketProb: number | null
          pickModelProb: number
          pickOdds: number | null
          pickTeam: string
          profitUnits: number | null
          projAwayScore: number
          projHomeScore: number
          projSpread: number
          projTotal: number
          season: number
          stadium: string | null
          teamTds: Json | null
          tieProb: number | null
          topScores: Json | null
          updatedAt: string
          weather: Json | null
          week: number
          winProbHome: number
          teamTotalAnchor: Json | null
        }
        Insert: {
          projectedWinner?: string | null
          projectedWinnerProb?: number | null
          homeSpreadOdds?: number | null
          awaySpreadOdds?: number | null
          overOdds?: number | null
          underOdds?: number | null
          betOptions?: Json | null
          bestBetType?: string | null
          bestBetSide?: string | null
          bestBetLabel?: string | null
          bestBetLine?: number | null
          bestBetOdds?: number | null
          bestBetBook?: string | null
          bestBetModelProb?: number | null
          bestBetMarketProb?: number | null
          bestBetEv?: number | null
          bestBetEdge?: number | null
          bestBetResult?: string | null
          actualAwayScore?: number | null
          actualHomeScore?: number | null
          awayMl?: number | null
          awayMlBook?: string | null
          awayQb?: string | null
          awayRating?: Json | null
          awayTeam: string
          blendedHomeProb: number
          confidence?: number | null
          createdAt?: string
          driveProbs?: Json | null
          edge?: number | null
          ev?: number | null
          evaluatedAt?: string | null
          factors?: Json | null
          favoriteCorrect?: boolean | null
          gameId: string
          gameday: string
          gametime?: string | null
          grade?: number | null
          homeCoverProb?: number | null
          homeMl?: number | null
          homeMlBook?: string | null
          homeQb?: string | null
          homeRating?: Json | null
          homeTeam: string
          kelly?: number | null
          marginBuckets?: Json | null
          marginStd?: number | null
          marketHomeProb?: number | null
          marketSpread?: number | null
          marketTotal?: number | null
          modelVersion?: string | null
          overProb?: number | null
          pickBlendedProb: number
          pickBook?: string | null
          pickCorrect?: boolean | null
          pickFairOdds?: number | null
          pickIsHome: boolean
          pickMarketProb?: number | null
          pickModelProb: number
          pickOdds?: number | null
          pickTeam: string
          profitUnits?: number | null
          projAwayScore: number
          projHomeScore: number
          projSpread: number
          projTotal: number
          season: number
          stadium?: string | null
          teamTds?: Json | null
          tieProb?: number | null
          topScores?: Json | null
          updatedAt?: string
          weather?: Json | null
          week: number
          winProbHome: number
          teamTotalAnchor?: Json | null
        }
        Update: {
          projectedWinner?: string | null
          projectedWinnerProb?: number | null
          homeSpreadOdds?: number | null
          awaySpreadOdds?: number | null
          overOdds?: number | null
          underOdds?: number | null
          betOptions?: Json | null
          bestBetType?: string | null
          bestBetSide?: string | null
          bestBetLabel?: string | null
          bestBetLine?: number | null
          bestBetOdds?: number | null
          bestBetBook?: string | null
          bestBetModelProb?: number | null
          bestBetMarketProb?: number | null
          bestBetEv?: number | null
          bestBetEdge?: number | null
          bestBetResult?: string | null
          actualAwayScore?: number | null
          actualHomeScore?: number | null
          awayMl?: number | null
          awayMlBook?: string | null
          awayQb?: string | null
          awayRating?: Json | null
          awayTeam?: string
          blendedHomeProb?: number
          confidence?: number | null
          createdAt?: string
          driveProbs?: Json | null
          edge?: number | null
          ev?: number | null
          evaluatedAt?: string | null
          factors?: Json | null
          favoriteCorrect?: boolean | null
          gameId?: string
          gameday?: string
          gametime?: string | null
          grade?: number | null
          homeCoverProb?: number | null
          homeMl?: number | null
          homeMlBook?: string | null
          homeQb?: string | null
          homeRating?: Json | null
          homeTeam?: string
          kelly?: number | null
          marginBuckets?: Json | null
          marginStd?: number | null
          marketHomeProb?: number | null
          marketSpread?: number | null
          marketTotal?: number | null
          modelVersion?: string | null
          overProb?: number | null
          pickBlendedProb?: number
          pickBook?: string | null
          pickCorrect?: boolean | null
          pickFairOdds?: number | null
          pickIsHome?: boolean
          pickMarketProb?: number | null
          pickModelProb?: number
          pickOdds?: number | null
          pickTeam?: string
          profitUnits?: number | null
          projAwayScore?: number
          projHomeScore?: number
          projSpread?: number
          projTotal?: number
          season?: number
          stadium?: string | null
          teamTds?: Json | null
          tieProb?: number | null
          topScores?: Json | null
          updatedAt?: string
          weather?: Json | null
          week?: number
          winProbHome?: number
          teamTotalAnchor?: Json | null
        }
        Relationships: []
      }
      nflParlaySims: {
        Row: { gameId: string; season: number; week: number; n: number; players: Json; updatedAt: string }
        Insert: { gameId: string; season: number; week: number; n: number; players: Json; updatedAt?: string }
        Update: { gameId?: string; season?: number; week?: number; n?: number; players?: Json; updatedAt?: string }
        Relationships: []
      }
      nflTdPredictions: {
        Row: {
          actualTds: number | null
          anytimeProb: number
          availability: number | null
          blendedProb: number
          confidence: number | null
          createdAt: string
          edge: number | null
          ev: number | null
          evaluatedAt: string | null
          expRecTds: number | null
          expRushTds: number | null
          expectedTds: number | null
          factors: Json | null
          fairOdds: number | null
          gameId: string
          grade: number | null
          headshot: string | null
          injuryStatus: string | null
          kelly: number | null
          marketBook: string | null
          marketFairProb: number | null
          marketOdds: number | null
          modelVersion: string | null
          opponent: string
          playProb: number | null
          playerId: string
          playerName: string
          position: string
          profitUnits: number | null
          recShare: number | null
          rushShare: number | null
          scored: boolean | null
          season: number
          team: string
          twoPlusProb: number | null
          updatedAt: string
          usage: Json | null
          week: number
        }
        Insert: {
          actualTds?: number | null
          anytimeProb: number
          availability?: number | null
          blendedProb: number
          confidence?: number | null
          createdAt?: string
          edge?: number | null
          ev?: number | null
          evaluatedAt?: string | null
          expRecTds?: number | null
          expRushTds?: number | null
          expectedTds?: number | null
          factors?: Json | null
          fairOdds?: number | null
          gameId: string
          grade?: number | null
          headshot?: string | null
          injuryStatus?: string | null
          kelly?: number | null
          marketBook?: string | null
          marketFairProb?: number | null
          marketOdds?: number | null
          modelVersion?: string | null
          opponent: string
          playProb?: number | null
          playerId: string
          playerName: string
          position: string
          profitUnits?: number | null
          recShare?: number | null
          rushShare?: number | null
          scored?: boolean | null
          season: number
          team: string
          twoPlusProb?: number | null
          updatedAt?: string
          usage?: Json | null
          week: number
        }
        Update: {
          actualTds?: number | null
          anytimeProb?: number
          availability?: number | null
          blendedProb?: number
          confidence?: number | null
          createdAt?: string
          edge?: number | null
          ev?: number | null
          evaluatedAt?: string | null
          expRecTds?: number | null
          expRushTds?: number | null
          expectedTds?: number | null
          factors?: Json | null
          fairOdds?: number | null
          gameId?: string
          grade?: number | null
          headshot?: string | null
          injuryStatus?: string | null
          kelly?: number | null
          marketBook?: string | null
          marketFairProb?: number | null
          marketOdds?: number | null
          modelVersion?: string | null
          opponent?: string
          playProb?: number | null
          playerId?: string
          playerName?: string
          position?: string
          profitUnits?: number | null
          recShare?: number | null
          rushShare?: number | null
          scored?: boolean | null
          season?: number
          team?: string
          twoPlusProb?: number | null
          updatedAt?: string
          usage?: Json | null
          week?: number
        }
        Relationships: [
          {
            foreignKeyName: "nflTdPredictions_gameId_fkey"
            columns: ["gameId"]
            isOneToOne: false
            referencedRelation: "nflGamePredictions"
            referencedColumns: ["gameId"]
          },
        ]
      }
      nflTeamRatings: {
        Row: {
          createdAt: string
          defEpa: number | null
          defStrength: number
          games: number | null
          netPtsPerGame: number
          offEpa: number | null
          offStrength: number
          rating: Json | null
          season: number
          team: string
          week: number
        }
        Insert: {
          createdAt?: string
          defEpa?: number | null
          defStrength: number
          games?: number | null
          netPtsPerGame: number
          offEpa?: number | null
          offStrength: number
          rating?: Json | null
          season: number
          team: string
          week: number
        }
        Update: {
          createdAt?: string
          defEpa?: number | null
          defStrength?: number
          games?: number | null
          netPtsPerGame?: number
          offEpa?: number | null
          offStrength?: number
          rating?: Json | null
          season?: number
          team?: string
          week?: number
        }
        Relationships: []
      }
      nflModelRuns: {
        Row: {
          error: string | null
          finishedAt: string | null
          id: string
          season: number | null
          startedAt: string
          status: string
          summary: Json | null
          week: number | null
        }
        Insert: {
          error?: string | null
          finishedAt?: string | null
          id?: string
          season?: number | null
          startedAt?: string
          status: string
          summary?: Json | null
          week?: number | null
        }
        Update: {
          error?: string | null
          finishedAt?: string | null
          id?: string
          season?: number | null
          startedAt?: string
          status?: string
          summary?: Json | null
          week?: number | null
        }
        Relationships: []
      }
      cbbGameLines: {
        Row: {
          gameId: number
          season: number
          gameDate: string | null
          homeId: number | null
          awayId: number | null
          spread: number | null
          total: number | null
          source: string
          espnChecked: boolean
          updatedAt: string
        }
        Insert: {
          gameId: number
          season: number
          gameDate?: string | null
          homeId?: number | null
          awayId?: number | null
          spread?: number | null
          total?: number | null
          source: string
          espnChecked?: boolean
          updatedAt?: string
        }
        Update: {
          gameId?: number
          season?: number
          gameDate?: string | null
          homeId?: number | null
          awayId?: number | null
          spread?: number | null
          total?: number | null
          source?: string
          espnChecked?: boolean
          updatedAt?: string
        }
        Relationships: []
      }
      cbbModelRuns: {
        Row: {
          id: number
          season: number | null
          gameDate: string | null
          status: string
          summary: Json | null
          error: string | null
          startedAt: string
          finishedAt: string | null
        }
        Insert: {
          id?: number
          season?: number | null
          gameDate?: string | null
          status?: string
          summary?: Json | null
          error?: string | null
          startedAt?: string
          finishedAt?: string | null
        }
        Update: {
          id?: number
          season?: number | null
          gameDate?: string | null
          status?: string
          summary?: Json | null
          error?: string | null
          startedAt?: string
          finishedAt?: string | null
        }
        Relationships: []
      }
      cbbSimGames: {
        Row: {
          gameId: number
          season: number
          gameDate: string
          startTime: string | null
          neutral: boolean
          conferenceGame: boolean
          notes: string | null
          venue: string | null
          venueCity: string | null
          homeId: number
          homeName: string
          homeShort: string | null
          homeAbbr: string | null
          homeLogo: string | null
          homeApRank: number | null
          awayId: number
          awayName: string
          awayShort: string | null
          awayAbbr: string | null
          awayLogo: string | null
          awayApRank: number | null
          projHomeScore: number
          projAwayScore: number
          projSpread: number
          projTotal: number
          possessions: number | null
          homeWinProb: number
          projectedWinner: string | null
          projectedWinnerProb: number | null
          otProb: number | null
          homeBy10Prob: number | null
          awayBy10Prob: number | null
          marginLow: number | null
          marginHigh: number | null
          totalLow: number | null
          totalHigh: number | null
          homeAdjO: number | null
          homeAdjD: number | null
          homeAdjEM: number | null
          homeTempo: number | null
          homeModelRank: number | null
          homeRecord: string | null
          awayAdjO: number | null
          awayAdjD: number | null
          awayAdjEM: number | null
          awayTempo: number | null
          awayModelRank: number | null
          awayRecord: string | null
          marketSpread: number | null
          marketTotal: number | null
          homeMl: number | null
          awayMl: number | null
          marketHomeWinProb: number | null
          homeCoverProb: number | null
          overProb: number | null
          factors: Json | null
          modelVersion: string | null
          actualHomeScore: number | null
          actualAwayScore: number | null
          winnerCorrect: boolean | null
          marginError: number | null
          totalError: number | null
          marketMarginError: number | null
          evaluatedAt: string | null
          createdAt: string
          updatedAt: string
        }
        Insert: {
          gameId: number
          season: number
          gameDate: string
          startTime?: string | null
          neutral?: boolean
          conferenceGame?: boolean
          notes?: string | null
          venue?: string | null
          venueCity?: string | null
          homeId: number
          homeName: string
          homeShort?: string | null
          homeAbbr?: string | null
          homeLogo?: string | null
          homeApRank?: number | null
          awayId: number
          awayName: string
          awayShort?: string | null
          awayAbbr?: string | null
          awayLogo?: string | null
          awayApRank?: number | null
          projHomeScore: number
          projAwayScore: number
          projSpread: number
          projTotal: number
          possessions?: number | null
          homeWinProb: number
          projectedWinner?: string | null
          projectedWinnerProb?: number | null
          otProb?: number | null
          homeBy10Prob?: number | null
          awayBy10Prob?: number | null
          marginLow?: number | null
          marginHigh?: number | null
          totalLow?: number | null
          totalHigh?: number | null
          homeAdjO?: number | null
          homeAdjD?: number | null
          homeAdjEM?: number | null
          homeTempo?: number | null
          homeModelRank?: number | null
          homeRecord?: string | null
          awayAdjO?: number | null
          awayAdjD?: number | null
          awayAdjEM?: number | null
          awayTempo?: number | null
          awayModelRank?: number | null
          awayRecord?: string | null
          marketSpread?: number | null
          marketTotal?: number | null
          homeMl?: number | null
          awayMl?: number | null
          marketHomeWinProb?: number | null
          homeCoverProb?: number | null
          overProb?: number | null
          factors?: Json | null
          modelVersion?: string | null
          actualHomeScore?: number | null
          actualAwayScore?: number | null
          winnerCorrect?: boolean | null
          marginError?: number | null
          totalError?: number | null
          marketMarginError?: number | null
          evaluatedAt?: string | null
          createdAt?: string
          updatedAt?: string
        }
        Update: {
          gameId?: number
          season?: number
          gameDate?: string
          startTime?: string | null
          neutral?: boolean
          conferenceGame?: boolean
          notes?: string | null
          venue?: string | null
          venueCity?: string | null
          homeId?: number
          homeName?: string
          homeShort?: string | null
          homeAbbr?: string | null
          homeLogo?: string | null
          homeApRank?: number | null
          awayId?: number
          awayName?: string
          awayShort?: string | null
          awayAbbr?: string | null
          awayLogo?: string | null
          awayApRank?: number | null
          projHomeScore?: number
          projAwayScore?: number
          projSpread?: number
          projTotal?: number
          possessions?: number | null
          homeWinProb?: number
          projectedWinner?: string | null
          projectedWinnerProb?: number | null
          otProb?: number | null
          homeBy10Prob?: number | null
          awayBy10Prob?: number | null
          marginLow?: number | null
          marginHigh?: number | null
          totalLow?: number | null
          totalHigh?: number | null
          homeAdjO?: number | null
          homeAdjD?: number | null
          homeAdjEM?: number | null
          homeTempo?: number | null
          homeModelRank?: number | null
          homeRecord?: string | null
          awayAdjO?: number | null
          awayAdjD?: number | null
          awayAdjEM?: number | null
          awayTempo?: number | null
          awayModelRank?: number | null
          awayRecord?: string | null
          marketSpread?: number | null
          marketTotal?: number | null
          homeMl?: number | null
          awayMl?: number | null
          marketHomeWinProb?: number | null
          homeCoverProb?: number | null
          overProb?: number | null
          factors?: Json | null
          modelVersion?: string | null
          actualHomeScore?: number | null
          actualAwayScore?: number | null
          winnerCorrect?: boolean | null
          marginError?: number | null
          totalError?: number | null
          marketMarginError?: number | null
          evaluatedAt?: string | null
          createdAt?: string
          updatedAt?: string
        }
        Relationships: []
      }
      cbbTeamRatings: {
        Row: {
          season: number
          teamId: number
          teamName: string
          shortName: string | null
          abbr: string | null
          logo: string | null
          adjO: number
          adjD: number
          adjEM: number
          tempo: number
          rank: number
          offRank: number | null
          defRank: number | null
          games: number | null
          wins: number | null
          losses: number | null
          asOf: string | null
          updatedAt: string
          atsWins: number | null
          atsLosses: number | null
          atsPushes: number | null
          atsFavWins: number | null
          atsFavLosses: number | null
          atsDogWins: number | null
          atsDogLosses: number | null
          atsHomeWins: number | null
          atsHomeLosses: number | null
          atsAwayWins: number | null
          atsAwayLosses: number | null
          avgCoverMargin: number | null
          overs: number | null
          unders: number | null
          totalPushes: number | null
          atsLast10: string | null
        }
        Insert: {
          season: number
          teamId: number
          teamName: string
          shortName?: string | null
          abbr?: string | null
          logo?: string | null
          adjO: number
          adjD: number
          adjEM: number
          tempo: number
          rank: number
          offRank?: number | null
          defRank?: number | null
          games?: number | null
          wins?: number | null
          losses?: number | null
          asOf?: string | null
          updatedAt?: string
          atsWins?: number | null
          atsLosses?: number | null
          atsPushes?: number | null
          atsFavWins?: number | null
          atsFavLosses?: number | null
          atsDogWins?: number | null
          atsDogLosses?: number | null
          atsHomeWins?: number | null
          atsHomeLosses?: number | null
          atsAwayWins?: number | null
          atsAwayLosses?: number | null
          avgCoverMargin?: number | null
          overs?: number | null
          unders?: number | null
          totalPushes?: number | null
          atsLast10?: string | null
        }
        Update: {
          season?: number
          teamId?: number
          teamName?: string
          shortName?: string | null
          abbr?: string | null
          logo?: string | null
          adjO?: number
          adjD?: number
          adjEM?: number
          tempo?: number
          rank?: number
          offRank?: number | null
          defRank?: number | null
          games?: number | null
          wins?: number | null
          losses?: number | null
          asOf?: string | null
          updatedAt?: string
          atsWins?: number | null
          atsLosses?: number | null
          atsPushes?: number | null
          atsFavWins?: number | null
          atsFavLosses?: number | null
          atsDogWins?: number | null
          atsDogLosses?: number | null
          atsHomeWins?: number | null
          atsHomeLosses?: number | null
          atsAwayWins?: number | null
          atsAwayLosses?: number | null
          avgCoverMargin?: number | null
          overs?: number | null
          unders?: number | null
          totalPushes?: number | null
          atsLast10?: string | null
        }
        Relationships: []
      }
      cbbGamePredictions: {
        Row: {
          awayTeamName: string
          createdAt: string | null
          gameDate: string
          gameTime: string | null
          grade: string | null
          homeTeamName: string
          id: string
          predictedAwayScore: number | null
          predictedHomeScore: number | null
          predictedTotalScore: number | null
          teamEdgeName: string | null
          vegasTotal: number | null
        }
        Insert: {
          awayTeamName: string
          createdAt?: string | null
          gameDate: string
          gameTime?: string | null
          grade?: string | null
          homeTeamName: string
          id?: string
          predictedAwayScore?: number | null
          predictedHomeScore?: number | null
          predictedTotalScore?: number | null
          teamEdgeName?: string | null
          vegasTotal?: number | null
        }
        Update: {
          awayTeamName?: string
          createdAt?: string | null
          gameDate?: string
          gameTime?: string | null
          grade?: string | null
          homeTeamName?: string
          id?: string
          predictedAwayScore?: number | null
          predictedHomeScore?: number | null
          predictedTotalScore?: number | null
          teamEdgeName?: string | null
          vegasTotal?: number | null
        }
        Relationships: []
      }
      dailyParlayPicks: {
        Row: {
          created_at: string | null
          createdBy: string | null
          fanDuelLink: string | null
          gameIds: string[]
          games: Json
          id: string
          odds: string | null
          parlayDate: string
          totalGames: number | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          createdBy?: string | null
          fanDuelLink?: string | null
          gameIds: string[]
          games: Json
          id?: string
          odds?: string | null
          parlayDate: string
          totalGames?: number | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          createdBy?: string | null
          fanDuelLink?: string | null
          gameIds?: string[]
          games?: Json
          id?: string
          odds?: string | null
          parlayDate?: string
          totalGames?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      environment: {
        Row: {
          createdAt: string | null
          gameId: number | null
          id: string
          isIndoorStadium: boolean | null
          temperature: number | null
          weatherCondition: string | null
          windDirection: string | null
          windSpeed: number | null
        }
        Insert: {
          createdAt?: string | null
          gameId?: number | null
          id?: string
          isIndoorStadium?: boolean | null
          temperature?: number | null
          weatherCondition?: string | null
          windDirection?: string | null
          windSpeed?: number | null
        }
        Update: {
          createdAt?: string | null
          gameId?: number | null
          id?: string
          isIndoorStadium?: boolean | null
          temperature?: number | null
          weatherCondition?: string | null
          windDirection?: string | null
          windSpeed?: number | null
        }
        Relationships: []
      }
      firstInningPredictions: {
        Row: {
          awayteamid: number
          awayteamname: string | null
          awayteamobp: number | null
          awayteamops: number | null
          awayteamrunspergame: number | null
          confidence: number | null
          createdat: string | null
          gamedate: string
          gameid: number
          homestarterbb9: number | null
          homestarterera: number | null
          homestarterso9: number | null
          homestarterwhip: number | null
          hometeamid: number
          hometeamname: string | null
          id: string
          modelversion: string | null
          norunprobability: number | null
          weatherfactor: number | null
        }
        Insert: {
          awayteamid: number
          awayteamname?: string | null
          awayteamobp?: number | null
          awayteamops?: number | null
          awayteamrunspergame?: number | null
          confidence?: number | null
          createdat?: string | null
          gamedate: string
          gameid: number
          homestarterbb9?: number | null
          homestarterera?: number | null
          homestarterso9?: number | null
          homestarterwhip?: number | null
          hometeamid: number
          hometeamname?: string | null
          id?: string
          modelversion?: string | null
          norunprobability?: number | null
          weatherfactor?: number | null
        }
        Update: {
          awayteamid?: number
          awayteamname?: string | null
          awayteamobp?: number | null
          awayteamops?: number | null
          awayteamrunspergame?: number | null
          confidence?: number | null
          createdat?: string | null
          gamedate?: string
          gameid?: number
          homestarterbb9?: number | null
          homestarterera?: number | null
          homestarterso9?: number | null
          homestarterwhip?: number | null
          hometeamid?: number
          hometeamname?: string | null
          id?: string
          modelversion?: string | null
          norunprobability?: number | null
          weatherfactor?: number | null
        }
        Relationships: []
      }
      gamePredictions: {
        Row: {
          actualAwayScore: number | null
          actualHomeScore: number | null
          actualTotalScore: number | null
          awayTeamId: number
          awayTeamName: string | null
          createdAt: string | null
          gameDate: string
          gameId: number
          gameTime: string | null
          grade: string | null
          homeTeamId: number
          homeTeamName: string | null
          id: string
          pickCorrect: boolean | null
          predictedAwayScore: number | null
          predictedHomeScore: number | null
          predictedTotalScore: number | null
          roiAt100: number | null
          scoreError: number | null
          summary: string | null
          teamEdgeId: number | null
          teamEdgeName: string | null
          teamEdgeOdds: number | null
          totalError: number | null
          vegasOdds: number | null
          winningTeam: number | null
        }
        Insert: {
          actualAwayScore?: number | null
          actualHomeScore?: number | null
          actualTotalScore?: number | null
          awayTeamId: number
          awayTeamName?: string | null
          createdAt?: string | null
          gameDate: string
          gameId: number
          gameTime?: string | null
          grade?: string | null
          homeTeamId: number
          homeTeamName?: string | null
          id?: string
          pickCorrect?: boolean | null
          predictedAwayScore?: number | null
          predictedHomeScore?: number | null
          predictedTotalScore?: number | null
          roiAt100?: number | null
          scoreError?: number | null
          summary?: string | null
          teamEdgeId?: number | null
          teamEdgeName?: string | null
          teamEdgeOdds?: number | null
          totalError?: number | null
          vegasOdds?: number | null
          winningTeam?: number | null
        }
        Update: {
          actualAwayScore?: number | null
          actualHomeScore?: number | null
          actualTotalScore?: number | null
          awayTeamId?: number
          awayTeamName?: string | null
          createdAt?: string | null
          gameDate?: string
          gameId?: number
          gameTime?: string | null
          grade?: string | null
          homeTeamId?: number
          homeTeamName?: string | null
          id?: string
          pickCorrect?: boolean | null
          predictedAwayScore?: number | null
          predictedHomeScore?: number | null
          predictedTotalScore?: number | null
          roiAt100?: number | null
          scoreError?: number | null
          summary?: string | null
          teamEdgeId?: number | null
          teamEdgeName?: string | null
          teamEdgeOdds?: number | null
          totalError?: number | null
          vegasOdds?: number | null
          winningTeam?: number | null
        }
        Relationships: []
      }
      gamePredictionsBeta: {
        Row: {
          actualAwayScore: number | null
          actualHomeScore: number | null
          actualTotalScore: number | null
          awayTeamId: number
          awayTeamName: string | null
          createdAt: string | null
          gameDate: string
          gameId: number
          gameTime: string | null
          grade: string | null
          homeTeamId: number
          homeTeamName: string | null
          id: string
          pickCorrect: boolean | null
          predictedAwayScore: number | null
          predictedHomeScore: number | null
          predictedTotalScore: number | null
          roiAt100: number | null
          scoreError: number | null
          summary: string | null
          teamEdgeId: number | null
          teamEdgeName: string | null
          teamEdgeOdds: number | null
          totalError: number | null
          vegasOdds: number | null
          winningTeam: number | null
        }
        Insert: {
          actualAwayScore?: number | null
          actualHomeScore?: number | null
          actualTotalScore?: number | null
          awayTeamId: number
          awayTeamName?: string | null
          createdAt?: string | null
          gameDate: string
          gameId: number
          gameTime?: string | null
          grade?: string | null
          homeTeamId: number
          homeTeamName?: string | null
          id?: string
          pickCorrect?: boolean | null
          predictedAwayScore?: number | null
          predictedHomeScore?: number | null
          predictedTotalScore?: number | null
          roiAt100?: number | null
          scoreError?: number | null
          summary?: string | null
          teamEdgeId?: number | null
          teamEdgeName?: string | null
          teamEdgeOdds?: number | null
          totalError?: number | null
          vegasOdds?: number | null
          winningTeam?: number | null
        }
        Update: {
          actualAwayScore?: number | null
          actualHomeScore?: number | null
          actualTotalScore?: number | null
          awayTeamId?: number
          awayTeamName?: string | null
          createdAt?: string | null
          gameDate?: string
          gameId?: number
          gameTime?: string | null
          grade?: string | null
          homeTeamId?: number
          homeTeamName?: string | null
          id?: string
          pickCorrect?: boolean | null
          predictedAwayScore?: number | null
          predictedHomeScore?: number | null
          predictedTotalScore?: number | null
          roiAt100?: number | null
          scoreError?: number | null
          summary?: string | null
          teamEdgeId?: number | null
          teamEdgeName?: string | null
          teamEdgeOdds?: number | null
          totalError?: number | null
          vegasOdds?: number | null
          winningTeam?: number | null
        }
        Relationships: []
      }
      games: {
        Row: {
          awayId: number | null
          awayScore: number | null
          awayTeam: string | null
          createdAt: string | null
          finalScore: number | null
          gameDate: string | null
          gameId: number | null
          homeId: number | null
          homeScore: number | null
          homeTeam: string | null
          homeWin: boolean | null
          id: string
          isDayGame: boolean | null
        }
        Insert: {
          awayId?: number | null
          awayScore?: number | null
          awayTeam?: string | null
          createdAt?: string | null
          finalScore?: number | null
          gameDate?: string | null
          gameId?: number | null
          homeId?: number | null
          homeScore?: number | null
          homeTeam?: string | null
          homeWin?: boolean | null
          id?: string
          isDayGame?: boolean | null
        }
        Update: {
          awayId?: number | null
          awayScore?: number | null
          awayTeam?: string | null
          createdAt?: string | null
          finalScore?: number | null
          gameDate?: string | null
          gameId?: number | null
          homeId?: number | null
          homeScore?: number | null
          homeTeam?: string | null
          homeWin?: boolean | null
          id?: string
          isDayGame?: boolean | null
        }
        Relationships: []
      }
      pitcherStats: {
        Row: {
          bb9: number | null
          createdAt: string | null
          era: number | null
          fip: number | null
          gameDate: string | null
          gameId: number
          hr9: number | null
          id: string
          inningsPitched: number | null
          isStarter: boolean | null
          losses: number | null
          pitcherId: number | null
          pitcherName: string | null
          so9: number | null
          team: string | null
          teamId: number
          teamName: string | null
          whip: number | null
          wins: number | null
        }
        Insert: {
          bb9?: number | null
          createdAt?: string | null
          era?: number | null
          fip?: number | null
          gameDate?: string | null
          gameId: number
          hr9?: number | null
          id?: string
          inningsPitched?: number | null
          isStarter?: boolean | null
          losses?: number | null
          pitcherId?: number | null
          pitcherName?: string | null
          so9?: number | null
          team?: string | null
          teamId: number
          teamName?: string | null
          whip?: number | null
          wins?: number | null
        }
        Update: {
          bb9?: number | null
          createdAt?: string | null
          era?: number | null
          fip?: number | null
          gameDate?: string | null
          gameId?: number
          hr9?: number | null
          id?: string
          inningsPitched?: number | null
          isStarter?: boolean | null
          losses?: number | null
          pitcherId?: number | null
          pitcherName?: string | null
          so9?: number | null
          team?: string | null
          teamId?: number
          teamName?: string | null
          whip?: number | null
          wins?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pitcherStats_gameId_fkey"
            columns: ["gameId"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["gameId"]
          },
        ]
      }
      playoff_brackets: {
        Row: {
          al_championship_winner: number | null
          al_division_1_winner: number | null
          al_division_2_winner: number | null
          al_wildcard_1_winner: number | null
          al_wildcard_2_winner: number | null
          bracket_name: string | null
          completed: boolean | null
          created_at: string | null
          id: string
          last_scored_at: string | null
          nl_championship_winner: number | null
          nl_division_1_winner: number | null
          nl_division_2_winner: number | null
          nl_wildcard_1_winner: number | null
          nl_wildcard_2_winner: number | null
          points_earned: number | null
          updated_at: string | null
          user_id: string | null
          world_series_champion: number | null
          year: number
        }
        Insert: {
          al_championship_winner?: number | null
          al_division_1_winner?: number | null
          al_division_2_winner?: number | null
          al_wildcard_1_winner?: number | null
          al_wildcard_2_winner?: number | null
          bracket_name?: string | null
          completed?: boolean | null
          created_at?: string | null
          id?: string
          last_scored_at?: string | null
          nl_championship_winner?: number | null
          nl_division_1_winner?: number | null
          nl_division_2_winner?: number | null
          nl_wildcard_1_winner?: number | null
          nl_wildcard_2_winner?: number | null
          points_earned?: number | null
          updated_at?: string | null
          user_id?: string | null
          world_series_champion?: number | null
          year?: number
        }
        Update: {
          al_championship_winner?: number | null
          al_division_1_winner?: number | null
          al_division_2_winner?: number | null
          al_wildcard_1_winner?: number | null
          al_wildcard_2_winner?: number | null
          bracket_name?: string | null
          completed?: boolean | null
          created_at?: string | null
          id?: string
          last_scored_at?: string | null
          nl_championship_winner?: number | null
          nl_division_1_winner?: number | null
          nl_division_2_winner?: number | null
          nl_wildcard_1_winner?: number | null
          nl_wildcard_2_winner?: number | null
          points_earned?: number | null
          updated_at?: string | null
          user_id?: string | null
          world_series_champion?: number | null
          year?: number
        }
        Relationships: []
      }
      playoff_results: {
        Row: {
          created_at: string | null
          games_lost: number | null
          games_won: number | null
          losing_team_id: number
          round: string
          series_end_date: string | null
          series_id: string
          updated_at: string | null
          winning_team_id: number
        }
        Insert: {
          created_at?: string | null
          games_lost?: number | null
          games_won?: number | null
          losing_team_id: number
          round: string
          series_end_date?: string | null
          series_id: string
          updated_at?: string | null
          winning_team_id: number
        }
        Update: {
          created_at?: string | null
          games_lost?: number | null
          games_won?: number | null
          losing_team_id?: number
          round?: string
          series_end_date?: string | null
          series_id?: string
          updated_at?: string | null
          winning_team_id?: number
        }
        Relationships: []
      }
      recentTeamPerformance: {
        Row: {
          battingAvg: number | null
          bbPctVsLhp: number | null
          bbPctVsRhp: number | null
          bullpenArmsUsedLast2Days: number | null
          bullpenEra: number | null
          bullpenFatigueRating: string | null
          bullpenInningsPitched: number | null
          bullpenIpLast3Days: number | null
          bullpenSo9: number | null
          bullpenWhip: number | null
          createdAt: string | null
          defEfficiency: number | null
          errorsPerGame: number | null
          hitsPerGame: number | null
          homeRunsPerGame: number | null
          id: string
          inningsPitched: number | null
          kPctVsLhp: number | null
          kPctVsRhp: number | null
          leftOnBase: number | null
          obp: number | null
          ops: number | null
          opsVsLhp: number | null
          opsVsRhp: number | null
          pitcherBb9: number | null
          pitcherEra: number | null
          pitcherFip: number | null
          pitcherHr9: number | null
          pitcherSo9: number | null
          pitcherWhip: number | null
          rbiPerGame: number | null
          runsPerGame: number | null
          slg: number | null
          strikeoutsPerGame: number | null
          teamId: number
          teamName: string | null
          walksPerGame: number | null
        }
        Insert: {
          battingAvg?: number | null
          bbPctVsLhp?: number | null
          bbPctVsRhp?: number | null
          bullpenArmsUsedLast2Days?: number | null
          bullpenEra?: number | null
          bullpenFatigueRating?: string | null
          bullpenInningsPitched?: number | null
          bullpenIpLast3Days?: number | null
          bullpenSo9?: number | null
          bullpenWhip?: number | null
          createdAt?: string | null
          defEfficiency?: number | null
          errorsPerGame?: number | null
          hitsPerGame?: number | null
          homeRunsPerGame?: number | null
          id?: string
          inningsPitched?: number | null
          kPctVsLhp?: number | null
          kPctVsRhp?: number | null
          leftOnBase?: number | null
          obp?: number | null
          ops?: number | null
          opsVsLhp?: number | null
          opsVsRhp?: number | null
          pitcherBb9?: number | null
          pitcherEra?: number | null
          pitcherFip?: number | null
          pitcherHr9?: number | null
          pitcherSo9?: number | null
          pitcherWhip?: number | null
          rbiPerGame?: number | null
          runsPerGame?: number | null
          slg?: number | null
          strikeoutsPerGame?: number | null
          teamId: number
          teamName?: string | null
          walksPerGame?: number | null
        }
        Update: {
          battingAvg?: number | null
          bbPctVsLhp?: number | null
          bbPctVsRhp?: number | null
          bullpenArmsUsedLast2Days?: number | null
          bullpenEra?: number | null
          bullpenFatigueRating?: string | null
          bullpenInningsPitched?: number | null
          bullpenIpLast3Days?: number | null
          bullpenSo9?: number | null
          bullpenWhip?: number | null
          createdAt?: string | null
          defEfficiency?: number | null
          errorsPerGame?: number | null
          hitsPerGame?: number | null
          homeRunsPerGame?: number | null
          id?: string
          inningsPitched?: number | null
          kPctVsLhp?: number | null
          kPctVsRhp?: number | null
          leftOnBase?: number | null
          obp?: number | null
          ops?: number | null
          opsVsLhp?: number | null
          opsVsRhp?: number | null
          pitcherBb9?: number | null
          pitcherEra?: number | null
          pitcherFip?: number | null
          pitcherHr9?: number | null
          pitcherSo9?: number | null
          pitcherWhip?: number | null
          rbiPerGame?: number | null
          runsPerGame?: number | null
          slg?: number | null
          strikeoutsPerGame?: number | null
          teamId?: number
          teamName?: string | null
          walksPerGame?: number | null
        }
        Relationships: []
      }
      simulationPredictions: {
        Row: {
          awayScore: number
          createdAt: string | null
          gameId: number
          homeScore: number
          id: string
          runNumber: number
          winner: string
        }
        Insert: {
          awayScore: number
          createdAt?: string | null
          gameId: number
          homeScore: number
          id?: string
          runNumber: number
          winner: string
        }
        Update: {
          awayScore?: number
          createdAt?: string | null
          gameId?: number
          homeScore?: number
          id?: string
          runNumber?: number
          winner?: string
        }
        Relationships: [
          {
            foreignKeyName: "simulationPredictions_gameId_fkey"
            columns: ["gameId"]
            isOneToOne: false
            referencedRelation: "todaysGames"
            referencedColumns: ["gameId"]
          },
        ]
      }
      simulationResults: {
        Row: {
          actualAwayScore: number | null
          actualHomeScore: number | null
          actualTotalScore: number | null
          avgAwayScore: number
          avgHomeScore: number
          awayScoreError: number | null
          blendedWinProb: number | null
          createdAt: string | null
          evaluatedAt: string | null
          gameId: number
          grade: number | null
          homeScoreError: number | null
          id: string
          marketWinProbHome: number | null
          pickCorrect: boolean | null
          scoreStdDev: number
          totalScoreError: number | null
          winningTeam: number | null
          winProbHome: number
        }
        Insert: {
          actualAwayScore?: number | null
          actualHomeScore?: number | null
          actualTotalScore?: number | null
          avgAwayScore: number
          avgHomeScore: number
          awayScoreError?: number | null
          blendedWinProb?: number | null
          createdAt?: string | null
          evaluatedAt?: string | null
          gameId: number
          grade?: number | null
          homeScoreError?: number | null
          id?: string
          marketWinProbHome?: number | null
          pickCorrect?: boolean | null
          scoreStdDev: number
          totalScoreError?: number | null
          winningTeam?: number | null
          winProbHome: number
        }
        Update: {
          actualAwayScore?: number | null
          actualHomeScore?: number | null
          actualTotalScore?: number | null
          avgAwayScore?: number
          avgHomeScore?: number
          awayScoreError?: number | null
          blendedWinProb?: number | null
          createdAt?: string | null
          evaluatedAt?: string | null
          gameId?: number
          grade?: number | null
          homeScoreError?: number | null
          id?: string
          marketWinProbHome?: number | null
          pickCorrect?: boolean | null
          scoreStdDev?: number
          totalScoreError?: number | null
          winningTeam?: number | null
          winProbHome?: number
        }
        Relationships: [
          {
            foreignKeyName: "simulationResults_gameId_fkey"
            columns: ["gameId"]
            isOneToOne: true
            referencedRelation: "todaysGames"
            referencedColumns: ["gameId"]
          },
        ]
      }
      teamDayNightSplits: {
        Row: {
          battingAvg: number | null
          createdAt: string | null
          defEfficiency: number | null
          errorsPerGame: number | null
          hitsPerGame: number | null
          homeRunsPerGame: number | null
          id: string
          leftOnBase: number | null
          obp: number | null
          ops: number | null
          rbiPerGame: number | null
          runsPerGame: number | null
          slg: number | null
          split: string
          strikeoutsPerGame: number | null
          teamId: number
          teamName: string | null
          walksPerGame: number | null
        }
        Insert: {
          battingAvg?: number | null
          createdAt?: string | null
          defEfficiency?: number | null
          errorsPerGame?: number | null
          hitsPerGame?: number | null
          homeRunsPerGame?: number | null
          id?: string
          leftOnBase?: number | null
          obp?: number | null
          ops?: number | null
          rbiPerGame?: number | null
          runsPerGame?: number | null
          slg?: number | null
          split: string
          strikeoutsPerGame?: number | null
          teamId: number
          teamName?: string | null
          walksPerGame?: number | null
        }
        Update: {
          battingAvg?: number | null
          createdAt?: string | null
          defEfficiency?: number | null
          errorsPerGame?: number | null
          hitsPerGame?: number | null
          homeRunsPerGame?: number | null
          id?: string
          leftOnBase?: number | null
          obp?: number | null
          ops?: number | null
          rbiPerGame?: number | null
          runsPerGame?: number | null
          slg?: number | null
          split?: string
          strikeoutsPerGame?: number | null
          teamId?: number
          teamName?: string | null
          walksPerGame?: number | null
        }
        Relationships: []
      }
      teamHomeAwaySplits: {
        Row: {
          battingAvg: number | null
          createdAt: string | null
          defEfficiency: number | null
          errorsPerGame: number | null
          hitsPerGame: number | null
          homeRunsPerGame: number | null
          id: string
          leftOnBase: number | null
          obp: number | null
          ops: number | null
          rbiPerGame: number | null
          runsPerGame: number | null
          slg: number | null
          split: string
          strikeoutsPerGame: number | null
          teamId: number
          teamName: string | null
          walksPerGame: number | null
        }
        Insert: {
          battingAvg?: number | null
          createdAt?: string | null
          defEfficiency?: number | null
          errorsPerGame?: number | null
          hitsPerGame?: number | null
          homeRunsPerGame?: number | null
          id?: string
          leftOnBase?: number | null
          obp?: number | null
          ops?: number | null
          rbiPerGame?: number | null
          runsPerGame?: number | null
          slg?: number | null
          split: string
          strikeoutsPerGame?: number | null
          teamId: number
          teamName?: string | null
          walksPerGame?: number | null
        }
        Update: {
          battingAvg?: number | null
          createdAt?: string | null
          defEfficiency?: number | null
          errorsPerGame?: number | null
          hitsPerGame?: number | null
          homeRunsPerGame?: number | null
          id?: string
          leftOnBase?: number | null
          obp?: number | null
          ops?: number | null
          rbiPerGame?: number | null
          runsPerGame?: number | null
          slg?: number | null
          split?: string
          strikeoutsPerGame?: number | null
          teamId?: number
          teamName?: string | null
          walksPerGame?: number | null
        }
        Relationships: []
      }
      teamStats: {
        Row: {
          battingAvg: number | null
          bullpenEra: number | null
          bullpenInningsPitched: number | null
          bullpenSo9: number | null
          bullpenWhip: number | null
          createdAt: string | null
          defEfficiency: number | null
          errorsPerGame: number | null
          gameDate: string | null
          gameId: number | null
          hitsPerGame: number | null
          homeRunsPerGame: number | null
          id: string
          isHome: boolean | null
          leftOnBase: number | null
          obp: number | null
          ops: number | null
          rbiPerGame: number | null
          runsPerGame: number | null
          slg: number | null
          strikeoutsPerGame: number | null
          teamId: number | null
          teamName: string | null
          walksPerGame: number | null
        }
        Insert: {
          battingAvg?: number | null
          bullpenEra?: number | null
          bullpenInningsPitched?: number | null
          bullpenSo9?: number | null
          bullpenWhip?: number | null
          createdAt?: string | null
          defEfficiency?: number | null
          errorsPerGame?: number | null
          gameDate?: string | null
          gameId?: number | null
          hitsPerGame?: number | null
          homeRunsPerGame?: number | null
          id?: string
          isHome?: boolean | null
          leftOnBase?: number | null
          obp?: number | null
          ops?: number | null
          rbiPerGame?: number | null
          runsPerGame?: number | null
          slg?: number | null
          strikeoutsPerGame?: number | null
          teamId?: number | null
          teamName?: string | null
          walksPerGame?: number | null
        }
        Update: {
          battingAvg?: number | null
          bullpenEra?: number | null
          bullpenInningsPitched?: number | null
          bullpenSo9?: number | null
          bullpenWhip?: number | null
          createdAt?: string | null
          defEfficiency?: number | null
          errorsPerGame?: number | null
          gameDate?: string | null
          gameId?: number | null
          hitsPerGame?: number | null
          homeRunsPerGame?: number | null
          id?: string
          isHome?: boolean | null
          leftOnBase?: number | null
          obp?: number | null
          ops?: number | null
          rbiPerGame?: number | null
          runsPerGame?: number | null
          slg?: number | null
          strikeoutsPerGame?: number | null
          teamId?: number | null
          teamName?: string | null
          walksPerGame?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "teamStats_gameId_fkey"
            columns: ["gameId"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["gameId"]
          },
        ]
      }
      todaysGames: {
        Row: {
          awayLineup: Json | null
          awayLineupHandedness: string | null
          awayPitcherId: number | null
          awayPitcherName: string | null
          awayStarterBb9: number | null
          awayStarterDaysRest: number | null
          awayStarterEra: number | null
          awayStarterHr9: number | null
          awayStarterInningsPitched: number | null
          awayStarterKPctVsLhb: number | null
          awayStarterKPctVsRhb: number | null
          awayStarterOpsVsLhb: number | null
          awayStarterOpsVsRhb: number | null
          awayStarterSo9: number | null
          awayStarterThrows: string | null
          awayStarterWhip: number | null
          awayTeamId: number
          awayTeamName: string | null
          createdAt: string | null
          gameDate: string
          gameId: number
          gameTime: string | null
          homeLineup: Json | null
          homeLineupHandedness: string | null
          homePitcherId: number | null
          homePitcherName: string | null
          homeStarterBb9: number | null
          homeStarterDaysRest: number | null
          homeStarterEra: number | null
          homeStarterHr9: number | null
          homeStarterInningsPitched: number | null
          homeStarterKPctVsLhb: number | null
          homeStarterKPctVsRhb: number | null
          homeStarterOpsVsLhb: number | null
          homeStarterOpsVsRhb: number | null
          homeStarterSo9: number | null
          homeStarterThrows: string | null
          homeStarterWhip: number | null
          homeTeamId: number
          homeTeamName: string | null
          lineupReady: boolean | null
          parkFactorHr: number | null
          parkFactorRuns: number | null
          predictionRan: boolean | null
          predictionRanAt: string | null
          venueName: string | null
        }
        Insert: {
          awayLineup?: Json | null
          awayLineupHandedness?: string | null
          awayPitcherId?: number | null
          awayPitcherName?: string | null
          awayStarterBb9?: number | null
          awayStarterDaysRest?: number | null
          awayStarterEra?: number | null
          awayStarterHr9?: number | null
          awayStarterInningsPitched?: number | null
          awayStarterKPctVsLhb?: number | null
          awayStarterKPctVsRhb?: number | null
          awayStarterOpsVsLhb?: number | null
          awayStarterOpsVsRhb?: number | null
          awayStarterSo9?: number | null
          awayStarterThrows?: string | null
          awayStarterWhip?: number | null
          awayTeamId: number
          awayTeamName?: string | null
          createdAt?: string | null
          gameDate: string
          gameId: number
          gameTime?: string | null
          homeLineup?: Json | null
          homeLineupHandedness?: string | null
          homePitcherId?: number | null
          homePitcherName?: string | null
          homeStarterBb9?: number | null
          homeStarterDaysRest?: number | null
          homeStarterEra?: number | null
          homeStarterHr9?: number | null
          homeStarterInningsPitched?: number | null
          homeStarterKPctVsLhb?: number | null
          homeStarterKPctVsRhb?: number | null
          homeStarterOpsVsLhb?: number | null
          homeStarterOpsVsRhb?: number | null
          homeStarterSo9?: number | null
          homeStarterThrows?: string | null
          homeStarterWhip?: number | null
          homeTeamId: number
          homeTeamName?: string | null
          lineupReady?: boolean | null
          parkFactorHr?: number | null
          parkFactorRuns?: number | null
          predictionRan?: boolean | null
          predictionRanAt?: string | null
          venueName?: string | null
        }
        Update: {
          awayLineup?: Json | null
          awayLineupHandedness?: string | null
          awayPitcherId?: number | null
          awayPitcherName?: string | null
          awayStarterBb9?: number | null
          awayStarterDaysRest?: number | null
          awayStarterEra?: number | null
          awayStarterHr9?: number | null
          awayStarterInningsPitched?: number | null
          awayStarterKPctVsLhb?: number | null
          awayStarterKPctVsRhb?: number | null
          awayStarterOpsVsLhb?: number | null
          awayStarterOpsVsRhb?: number | null
          awayStarterSo9?: number | null
          awayStarterThrows?: string | null
          awayStarterWhip?: number | null
          awayTeamId?: number
          awayTeamName?: string | null
          createdAt?: string | null
          gameDate?: string
          gameId?: number
          gameTime?: string | null
          homeLineup?: Json | null
          homeLineupHandedness?: string | null
          homePitcherId?: number | null
          homePitcherName?: string | null
          homeStarterBb9?: number | null
          homeStarterDaysRest?: number | null
          homeStarterEra?: number | null
          homeStarterHr9?: number | null
          homeStarterInningsPitched?: number | null
          homeStarterKPctVsLhb?: number | null
          homeStarterKPctVsRhb?: number | null
          homeStarterOpsVsLhb?: number | null
          homeStarterOpsVsRhb?: number | null
          homeStarterSo9?: number | null
          homeStarterThrows?: string | null
          homeStarterWhip?: number | null
          homeTeamId?: number
          homeTeamName?: string | null
          lineupReady?: boolean | null
          parkFactorHr?: number | null
          parkFactorRuns?: number | null
          predictionRan?: boolean | null
          predictionRanAt?: string | null
          venueName?: string | null
        }
        Relationships: []
      }
      vegasLines: {
        Row: {
          awayMoneyline: number | null
          closingLineMovement: string | null
          createdAt: string | null
          gameId: number
          homeMoneyline: number | null
          id: string
          overUnder: number | null
          runLineAway: number | null
          runLineHome: number | null
        }
        Insert: {
          awayMoneyline?: number | null
          closingLineMovement?: string | null
          createdAt?: string | null
          gameId: number
          homeMoneyline?: number | null
          id?: string
          overUnder?: number | null
          runLineAway?: number | null
          runLineHome?: number | null
        }
        Update: {
          awayMoneyline?: number | null
          closingLineMovement?: string | null
          createdAt?: string | null
          gameId?: number
          homeMoneyline?: number | null
          id?: string
          overUnder?: number | null
          runLineAway?: number | null
          runLineHome?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "vegasLines_gameId_fkey"
            columns: ["gameId"]
            isOneToOne: true
            referencedRelation: "todaysGames"
            referencedColumns: ["gameId"]
          },
        ]
      }
    }
    Views: {
      gradeCalibration: {
        Row: {
          avgScoreError: number | null
          avgTotalError: number | null
          gradeBucket: number | null
          picks: number | null
          totalRoiAt100: number | null
          winRate: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      get_user_display_names: {
        Args: { user_ids: string[] }
        Returns: {
          display_name: string
          email: string
          user_id: string
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
