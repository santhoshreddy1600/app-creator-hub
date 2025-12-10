import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChevronDown, ChevronUp, Home, Compass, Droplets, ArrowUpDown, DoorOpen, BedDouble, Info } from "lucide-react";
import { Input } from "@/components/ui/input";

// Floor purpose options
const FLOOR_PURPOSES = [
  { value: "residential", label: "Residential (Standard)" },
  { value: "parking", label: "Parking Only (Optional)" },
  { value: "single_room", label: "Single Room" },
  { value: "1bhk", label: "1 BHK Unit" },
  { value: "2bhk", label: "2 BHK Unit" },
  { value: "3bhk", label: "3 BHK Unit" },
  { value: "office", label: "Office Space" },
  { value: "commercial", label: "Commercial Space" },
  { value: "storage", label: "Storage / Utility" },
  { value: "terrace", label: "Terrace / Rooftop" },
];

// Entrance/Hall positions based on Vasthu
const ENTRANCE_POSITIONS = [
  { value: "north", label: "North Entrance" },
  { value: "northeast", label: "Northeast Entrance (Best for Vasthu)" },
  { value: "east", label: "East Entrance (Auspicious)" },
  { value: "southeast", label: "Southeast Entrance" },
  { value: "south", label: "South Entrance" },
  { value: "southwest", label: "Southwest Entrance" },
  { value: "west", label: "West Entrance" },
  { value: "northwest", label: "Northwest Entrance" },
];

// Advanced features options
const ADVANCED_FEATURES = [
  { value: "home_theater", label: "Home Theater" },
  { value: "entertainment", label: "Entertainment Room" },
  { value: "gym", label: "Gym / Fitness Room" },
  { value: "smart_home", label: "Smart Home Features" },
  { value: "home_office", label: "Home Office" },
  { value: "library", label: "Library / Study" },
  { value: "game_room", label: "Game Room" },
  { value: "wine_cellar", label: "Wine Cellar" },
  { value: "spa", label: "Spa / Sauna" },
  { value: "pool", label: "Swimming Pool" },
  { value: "garden", label: "Indoor Garden" },
  { value: "servant_quarter", label: "Servant Quarter" },
];

// Vasthu room placement options
const VASTHU_ROOM_PLACEMENTS = [
  { value: "pooja_northeast", label: "Pooja Room in Northeast" },
  { value: "kitchen_southeast", label: "Kitchen in Southeast" },
  { value: "master_southwest", label: "Master Bedroom in Southwest" },
  { value: "living_north", label: "Living Room in North" },
  { value: "dining_west", label: "Dining in West" },
  { value: "study_east", label: "Study in East" },
  { value: "bathroom_northwest", label: "Bathroom in Northwest" },
  { value: "stairs_south", label: "Stairs in South/Southwest" },
];

// Borewell direction options
const BOREWELL_DIRECTIONS = [
  { value: "northeast", label: "Northeast (Recommended)" },
  { value: "north", label: "North" },
  { value: "east", label: "East" },
  { value: "northwest", label: "Northwest" },
  { value: "west", label: "West" },
];

export interface FloorConfig {
  purpose: string;
  features: string[];
  vasthuPlacements: string[];
  bhkOverride?: number | null;
}

export interface VasthuConfig {
  enabled: boolean;
  borewellDirection: string;
  entrancePosition: string;
  secondaryEntrance: string;
  hasLift: boolean;
}

interface FloorConfigurationProps {
  floors: number;
  totalBhk: number;
  onConfigChange: (configs: FloorConfig[], vasthuConfig: VasthuConfig) => void;
}

const getFloorName = (index: number, totalFloors: number): string => {
  if (index === 0) return "Ground Floor";
  if (index === totalFloors - 1 && totalFloors > 1) return `${getOrdinal(index)} Floor (Top)`;
  return `${getOrdinal(index)} Floor`;
};

const getOrdinal = (n: number): string => {
  const ordinals = ["Ground", "First", "Second", "Third", "Fourth", "Fifth"];
  return ordinals[n] || `${n}th`;
};

export const FloorConfiguration = ({ floors, totalBhk, onConfigChange }: FloorConfigurationProps) => {
  const [floorConfigs, setFloorConfigs] = useState<FloorConfig[]>([]);
  const [vasthuConfig, setVasthuConfig] = useState<VasthuConfig>({
    enabled: false,
    borewellDirection: "",
    entrancePosition: "",
    secondaryEntrance: "",
    hasLift: false,
  });
  const [expandedFloors, setExpandedFloors] = useState<number[]>([0]);

  // Initialize floor configs when floor count changes
  useEffect(() => {
    const newConfigs: FloorConfig[] = [];
    for (let i = 0; i < floors; i++) {
      if (floorConfigs[i]) {
        newConfigs.push(floorConfigs[i]);
      } else {
        newConfigs.push({
          purpose: i === 0 ? "" : "",
          features: [],
          vasthuPlacements: [],
          bhkOverride: null,
        });
      }
    }
    setFloorConfigs(newConfigs);
  }, [floors]);

  // Notify parent of changes
  useEffect(() => {
    if (floorConfigs.length > 0) {
      onConfigChange(floorConfigs, vasthuConfig);
    }
  }, [floorConfigs, vasthuConfig]);

  // Calculate smart BHK distribution
  const calculateBhkDistribution = () => {
    if (totalBhk <= 0 || floors <= 0) return [];
    
    const distribution: { floor: string; bhk: number; isOverride: boolean; isParking: boolean }[] = [];
    
    // Identify parking/non-residential floors
    const parkingFloors: number[] = [];
    const residentialFloors: number[] = [];
    
    for (let i = 0; i < floors; i++) {
      const purpose = floorConfigs[i]?.purpose || '';
      if (purpose === 'parking' || purpose === 'terrace' || purpose === 'storage') {
        parkingFloors.push(i);
      } else {
        residentialFloors.push(i);
      }
    }
    
    // Calculate overrides first
    let totalOverrides = 0;
    const hasOverrides: boolean[] = [];
    for (let i = 0; i < floors; i++) {
      const override = floorConfigs[i]?.bhkOverride;
      if (override !== null && override !== undefined && override > 0) {
        hasOverrides.push(true);
        totalOverrides += override;
      } else {
        hasOverrides.push(false);
      }
    }
    
    // Remaining BHK to distribute
    const remainingBhk = Math.max(0, totalBhk - totalOverrides);
    const floorsWithoutOverride = residentialFloors.filter((_, idx) => {
      const floorIdx = residentialFloors[idx];
      return !hasOverrides[floorIdx];
    });
    
    const basePerFloor = floorsWithoutOverride.length > 0 ? Math.floor(remainingBhk / floorsWithoutOverride.length) : 0;
    const extraBedrooms = floorsWithoutOverride.length > 0 ? remainingBhk % floorsWithoutOverride.length : 0;
    
    let autoDistributedIndex = 0;
    for (let i = 0; i < floors; i++) {
      const isParking = parkingFloors.includes(i);
      const override = floorConfigs[i]?.bhkOverride;
      
      if (isParking) {
        distribution.push({
          floor: getFloorName(i, floors),
          bhk: 0,
          isOverride: false,
          isParking: true,
        });
      } else if (override !== null && override !== undefined && override > 0) {
        distribution.push({
          floor: getFloorName(i, floors),
          bhk: override,
          isOverride: true,
          isParking: false,
        });
      } else {
        const extraForThisFloor = autoDistributedIndex < extraBedrooms ? 1 : 0;
        const bhkForFloor = floorsWithoutOverride.length > 0 ? basePerFloor + extraForThisFloor : 0;
        distribution.push({
          floor: getFloorName(i, floors),
          bhk: Math.max(0, bhkForFloor),
          isOverride: false,
          isParking: false,
        });
        autoDistributedIndex++;
      }
    }
    
    return distribution;
  };

  const bhkDistribution = calculateBhkDistribution();
  const totalDistributed = bhkDistribution.reduce((sum, d) => sum + d.bhk, 0);

  const updateFloorConfig = (index: number, updates: Partial<FloorConfig>) => {
    setFloorConfigs(prev => {
      const newConfigs = [...prev];
      newConfigs[index] = { ...newConfigs[index], ...updates };
      return newConfigs;
    });
  };

  const toggleFeature = (floorIndex: number, feature: string) => {
    setFloorConfigs(prev => {
      const newConfigs = [...prev];
      const currentFeatures = newConfigs[floorIndex].features;
      if (currentFeatures.includes(feature)) {
        newConfigs[floorIndex].features = currentFeatures.filter(f => f !== feature);
      } else {
        newConfigs[floorIndex].features = [...currentFeatures, feature];
      }
      return newConfigs;
    });
  };

  const toggleVasthuPlacement = (floorIndex: number, placement: string) => {
    setFloorConfigs(prev => {
      const newConfigs = [...prev];
      const currentPlacements = newConfigs[floorIndex].vasthuPlacements;
      if (currentPlacements.includes(placement)) {
        newConfigs[floorIndex].vasthuPlacements = currentPlacements.filter(p => p !== placement);
      } else {
        newConfigs[floorIndex].vasthuPlacements = [...currentPlacements, placement];
      }
      return newConfigs;
    });
  };

  const toggleFloorExpanded = (index: number) => {
    setExpandedFloors(prev => {
      if (prev.includes(index)) {
        return prev.filter(i => i !== index);
      }
      return [...prev, index];
    });
  };

  if (floors <= 0) return null;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm font-medium text-foreground">
        <Home className="h-4 w-4 text-primary" />
        <span>Floor-by-Floor Configuration</span>
      </div>

      {/* BHK Distribution Preview */}
      {totalBhk > 0 && floors > 0 && (
        <Card className="bg-gradient-to-r from-primary/5 to-accent/5 border-primary/30">
          <CardContent className="pt-4">
            <div className="flex items-center gap-2 mb-3">
              <BedDouble className="h-4 w-4 text-primary" />
              <span className="text-sm font-medium">BHK Distribution Preview</span>
              <Badge variant="outline" className="ml-auto text-xs">
                {totalDistributed}/{totalBhk} BHK
              </Badge>
            </div>
            <div className="grid gap-2">
              {bhkDistribution.map((dist, idx) => (
                <div 
                  key={idx} 
                  className={`flex items-center justify-between px-3 py-2 rounded-lg text-sm ${
                    dist.isParking 
                      ? 'bg-muted/50 text-muted-foreground' 
                      : dist.isOverride 
                        ? 'bg-accent/20 border border-accent/30' 
                        : 'bg-background border border-border/50'
                  }`}
                >
                  <span className="font-medium">{dist.floor}</span>
                  <div className="flex items-center gap-2">
                    {dist.isParking ? (
                      <Badge variant="secondary" className="text-xs">Parking</Badge>
                    ) : (
                      <>
                        <span className="text-primary font-bold">{dist.bhk} BHK</span>
                        {dist.isOverride && (
                          <Badge variant="outline" className="text-xs text-accent-foreground">Custom</Badge>
                        )}
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
            {totalDistributed !== totalBhk && (
              <div className="flex items-center gap-2 mt-3 text-xs text-amber-600 bg-amber-50 dark:bg-amber-900/20 px-3 py-2 rounded-lg">
                <Info className="h-3 w-3" />
                <span>
                  {totalDistributed > totalBhk 
                    ? `Overallocated by ${totalDistributed - totalBhk} bedroom(s). Adjust manual overrides.`
                    : `${totalBhk - totalDistributed} bedroom(s) not allocated. Add more floors or adjust configuration.`
                  }
                </span>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Vasthu Enable Toggle */}
      <Card className="bg-muted/30 border-primary/20">
        <CardContent className="pt-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-primary" />
              <span className="text-sm font-medium">Enable Vasthu Preferences</span>
            </div>
            <Checkbox
              checked={vasthuConfig.enabled}
              onCheckedChange={(checked) => 
                setVasthuConfig(prev => ({ ...prev, enabled: !!checked }))
              }
            />
          </div>
          {vasthuConfig.enabled && (
            <p className="text-xs text-muted-foreground mt-2">
              Configure Vasthu-compliant room placements and borewell direction
            </p>
          )}
        </CardContent>
      </Card>

      {/* Entrance Position (only shown when Vasthu is enabled) */}
      {vasthuConfig.enabled && (
        <Card className="bg-muted/30 border-primary/20">
          <CardContent className="pt-4 space-y-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <DoorOpen className="h-4 w-4 text-primary" />
                <Label className="text-sm font-medium">Main Entrance Position</Label>
              </div>
              <Select
                value={vasthuConfig.entrancePosition}
                onValueChange={(value) => 
                  setVasthuConfig(prev => ({ ...prev, entrancePosition: value }))
                }
              >
                <SelectTrigger className="bg-background">
                  <SelectValue placeholder="Select main entrance direction" />
                </SelectTrigger>
                <SelectContent>
                  {ENTRANCE_POSITIONS.map((pos) => (
                    <SelectItem key={pos.value} value={pos.value}>
                      {pos.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                North and East entrances are considered most auspicious in Vasthu
              </p>
            </div>

            {/* Secondary Entrance (Optional) */}
            <div className="space-y-3 pt-2 border-t border-border/50">
              <div className="flex items-center gap-2">
                <Home className="h-4 w-4 text-muted-foreground" />
                <Label className="text-sm font-medium">Secondary Entrance (Optional)</Label>
              </div>
              <Select
                value={vasthuConfig.secondaryEntrance}
                onValueChange={(value) => 
                  setVasthuConfig(prev => ({ ...prev, secondaryEntrance: value }))
                }
              >
                <SelectTrigger className="bg-background">
                  <SelectValue placeholder="No secondary entrance" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No Secondary Entrance</SelectItem>
                  {ENTRANCE_POSITIONS.filter(pos => pos.value !== vasthuConfig.entrancePosition).map((pos) => (
                    <SelectItem key={pos.value} value={pos.value}>
                      {pos.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Add a second entrance for service access or back entry
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Lift Option (for multi-floor buildings) */}
      {floors > 1 && (
        <Card className="bg-muted/30 border-accent/20">
          <CardContent className="pt-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ArrowUpDown className="h-4 w-4 text-accent" />
                <div>
                  <span className="text-sm font-medium">Include Lift / Elevator</span>
                  <p className="text-xs text-muted-foreground">
                    Lift will be positioned opposite to main entrance
                  </p>
                </div>
              </div>
              <Checkbox
                checked={vasthuConfig.hasLift}
                onCheckedChange={(checked) => 
                  setVasthuConfig(prev => ({ ...prev, hasLift: !!checked }))
                }
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Borewell Direction (only shown when Vasthu is enabled) */}
      {vasthuConfig.enabled && (
        <Card className="bg-muted/30 border-accent/20">
          <CardContent className="pt-4 space-y-3">
            <div className="flex items-center gap-2">
              <Droplets className="h-4 w-4 text-accent" />
              <Label className="text-sm font-medium">Borewell Direction (Ground Floor)</Label>
            </div>
            <Select
              value={vasthuConfig.borewellDirection}
              onValueChange={(value) => 
                setVasthuConfig(prev => ({ ...prev, borewellDirection: value }))
              }
            >
              <SelectTrigger className="bg-background">
                <SelectValue placeholder="Select borewell direction" />
              </SelectTrigger>
              <SelectContent>
                {BOREWELL_DIRECTIONS.map((dir) => (
                  <SelectItem key={dir.value} value={dir.value}>
                    {dir.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Northeast is ideal for water sources as per Vasthu Shastra
            </p>
          </CardContent>
        </Card>
      )}

      {/* Floor Configuration Cards */}
      <div className="space-y-3">
        {Array.from({ length: floors }).map((_, index) => (
          <Collapsible
            key={index}
            open={expandedFloors.includes(index)}
            onOpenChange={() => toggleFloorExpanded(index)}
          >
            <Card className="overflow-hidden">
            <CollapsibleTrigger className="w-full">
              <CardHeader className="py-3 px-4 flex flex-row items-center justify-between bg-muted/50 hover:bg-muted/70 transition-colors">
                <div className="flex items-center gap-3">
                  <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                    <span className="text-sm font-bold text-primary">{index === 0 ? "G" : index}</span>
                  </div>
                  <div className="text-left">
                    <CardTitle className="text-sm font-medium">
                      {getFloorName(index, floors)}
                    </CardTitle>
                    {floorConfigs[index]?.purpose && (
                      <p className="text-xs text-muted-foreground">
                        {FLOOR_PURPOSES.find(p => p.value === floorConfigs[index].purpose)?.label}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {floorConfigs[index]?.features.length > 0 && (
                    <Badge variant="secondary" className="text-xs">
                      {floorConfigs[index].features.length} features
                    </Badge>
                  )}
                  {expandedFloors.includes(index) ? (
                    <ChevronUp className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                  )}
                </div>
              </CardHeader>
            </CollapsibleTrigger>

            <CollapsibleContent>
              <CardContent className="pt-4 space-y-4">
                {/* Floor Purpose */}
                <div className="space-y-2">
                  <Label className="text-sm">Floor Purpose / Layout</Label>
                  <Select
                    value={floorConfigs[index]?.purpose || ""}
                    onValueChange={(value) => updateFloorConfig(index, { purpose: value })}
                  >
                    <SelectTrigger className="bg-background">
                      <SelectValue placeholder="Select floor purpose" />
                    </SelectTrigger>
                    <SelectContent>
                      {FLOOR_PURPOSES.map((purpose) => (
                        <SelectItem key={purpose.value} value={purpose.value}>
                          {purpose.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* BHK Override (only for residential floors) */}
                {floorConfigs[index]?.purpose !== 'parking' && 
                 floorConfigs[index]?.purpose !== 'terrace' && 
                 floorConfigs[index]?.purpose !== 'storage' && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <BedDouble className="h-4 w-4 text-primary" />
                      <Label className="text-sm">BHK Override (Optional)</Label>
                    </div>
                    <div className="flex items-center gap-3">
                      <Input
                        type="number"
                        min="0"
                        max="10"
                        placeholder="Auto"
                        value={floorConfigs[index]?.bhkOverride ?? ""}
                        onChange={(e) => {
                          const value = e.target.value === "" ? null : parseInt(e.target.value);
                          updateFloorConfig(index, { bhkOverride: value });
                        }}
                        className="w-24 bg-background"
                      />
                      <span className="text-xs text-muted-foreground">
                        Leave empty for automatic distribution
                      </span>
                    </div>
                  </div>
                )}

                {/* Only show these options for non-parking floors */}
                {floorConfigs[index]?.purpose !== 'parking' && 
                 floorConfigs[index]?.purpose !== 'terrace' && 
                 floorConfigs[index]?.purpose !== 'storage' && (
                  <>
                    {/* Advanced Features */}
                    <div className="space-y-2">
                      <Label className="text-sm">Advanced Features (Optional)</Label>
                      <div className="grid grid-cols-2 gap-2">
                        {ADVANCED_FEATURES.map((feature) => (
                          <div
                            key={feature.value}
                            className="flex items-center space-x-2"
                          >
                            <Checkbox
                              id={`floor-${index}-${feature.value}`}
                              checked={floorConfigs[index]?.features.includes(feature.value) || false}
                              onCheckedChange={() => toggleFeature(index, feature.value)}
                            />
                            <label
                              htmlFor={`floor-${index}-${feature.value}`}
                              className="text-xs cursor-pointer"
                            >
                              {feature.label}
                            </label>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Vasthu Room Placements (only if Vasthu is enabled) */}
                    {vasthuConfig.enabled && (
                      <div className="space-y-2 pt-2 border-t">
                        <div className="flex items-center gap-2">
                          <Compass className="h-3 w-3 text-primary" />
                          <Label className="text-sm">Vasthu Room Placements</Label>
                        </div>
                        <div className="grid grid-cols-1 gap-2">
                          {VASTHU_ROOM_PLACEMENTS.map((placement) => (
                            <div
                              key={placement.value}
                              className="flex items-center space-x-2"
                            >
                              <Checkbox
                                id={`floor-${index}-vasthu-${placement.value}`}
                                checked={floorConfigs[index]?.vasthuPlacements.includes(placement.value) || false}
                                onCheckedChange={() => toggleVasthuPlacement(index, placement.value)}
                              />
                              <label
                                htmlFor={`floor-${index}-vasthu-${placement.value}`}
                                className="text-xs cursor-pointer"
                              >
                                {placement.label}
                              </label>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* Show message for parking/terrace floors */}
                {(floorConfigs[index]?.purpose === 'parking' || 
                  floorConfigs[index]?.purpose === 'terrace' || 
                  floorConfigs[index]?.purpose === 'storage') && (
                  <div className="text-sm text-muted-foreground bg-muted/50 rounded-lg px-3 py-2">
                    No additional options for {floorConfigs[index]?.purpose} floor
                  </div>
                )}
              </CardContent>
            </CollapsibleContent>
          </Card>
        </Collapsible>
      ))}
      </div>
    </div>
  );
};

export default FloorConfiguration;
