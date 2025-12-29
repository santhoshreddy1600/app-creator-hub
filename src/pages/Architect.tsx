import { NavigationBar } from "@/components/NavigationBar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ArrowLeft, Sparkles, Download, Clock, Loader2, Video, ListVideo, MessageCircle, Image, Play, BarChart3, X, RefreshCw } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import FloorConfiguration, { FloorConfig, VasthuConfig } from "@/components/FloorConfiguration";
import ArchitectChat from "@/components/ArchitectChat";
import paymentQr100 from "@/assets/payment-qr-100.jpeg";
import paymentQr200 from "@/assets/payment-qr-200.jpeg";

const Architect = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [sqft, setSqft] = useState("");
  const [bhk, setBhk] = useState("");
  const [facing, setFacing] = useState("");
  const [width, setWidth] = useState("");
  const [length, setLength] = useState("");
  const [floors, setFloors] = useState("1");
  const [showPayment, setShowPayment] = useState(false);
  const [showUtrInput, setShowUtrInput] = useState(false);
  const [utrNumber, setUtrNumber] = useState("");
  const [isSubmittingUtr, setIsSubmittingUtr] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generatedPlan, setGeneratedPlan] = useState("");
  const [currentPlanId, setCurrentPlanId] = useState<string | null>(null);
  const [planType, setPlanType] = useState<"2d" | "video">("2d");
  const [currentAmount, setCurrentAmount] = useState(100);
  const [progressStatus, setProgressStatus] = useState<"idle" | "waiting_approval" | "generating" | "completed">("idle");
  const [progressMessage, setProgressMessage] = useState("");
  const [videoProgress, setVideoProgress] = useState<{
    currentRoom: string | null;
    completedRooms: string[];
    completedVideos: { name: string; url: string }[];
    totalRooms: string[];
    error?: string;
  } | null>(null);
  const [floorConfigs, setFloorConfigs] = useState<FloorConfig[]>([]);
  const [vasthuConfig, setVasthuConfig] = useState<VasthuConfig>({ enabled: false, borewellDirection: "", entrancePosition: "", secondaryEntrance: "", hasLift: false });
  const [showChat, setShowChat] = useState(false);
  const [showFeaturesPanel, setShowFeaturesPanel] = useState(false);
  const [userStats, setUserStats] = useState<{ totalPlans: number; totalVideos: number; completedPlans: { id: string; type: string; createdAt: string; file: string | null }[] }>({ totalPlans: 0, totalVideos: 0, completedPlans: [] });
  const [loadingStats, setLoadingStats] = useState(true);

  const handleFloorConfigChange = (configs: FloorConfig[], vasthu: VasthuConfig) => {
    setFloorConfigs(configs);
    setVasthuConfig(vasthu);
  };

  const resetForm = () => {
    setSqft("");
    setBhk("");
    setFacing("");
    setWidth("");
    setLength("");
    setFloors("1");
    setGeneratedPlan("");
    setCurrentPlanId(null);
    setProgressStatus("idle");
    setProgressMessage("");
    setVideoProgress(null);
    setFloorConfigs([]);
    setVasthuConfig({ enabled: false, borewellDirection: "", entrancePosition: "", secondaryEntrance: "", hasLift: false });
    setShowPayment(false);
    setShowUtrInput(false);
    setUtrNumber("");
  };

  // Auto-calculate sqft from width and length
  useEffect(() => {
    if (width && length) {
      const calculatedSqft = (parseFloat(width) * parseFloat(length)).toString();
      setSqft(calculatedSqft);
    }
  }, [width, length]);

  // Fetch user stats
  useEffect(() => {
    const fetchStats = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        const { data: plans, error } = await supabase
          .from("architect_plans")
          .select("id, plan_type, created_at, ai_generated_file, payment_status")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false });

        if (error) throw error;

        const completedPlans = (plans || [])
          .filter(p => p.payment_status === "completed" && p.ai_generated_file)
          .map(p => ({
            id: p.id,
            type: p.plan_type,
            createdAt: p.created_at,
            file: p.ai_generated_file
          }));

        const totalPlans = completedPlans.filter(p => p.type === "2d").length;
        const totalVideos = completedPlans.filter(p => p.type === "video").length;

        setUserStats({ totalPlans, totalVideos, completedPlans });
      } catch (error) {
        console.error("Error fetching stats:", error);
      } finally {
        setLoadingStats(false);
      }
    };

    fetchStats();
  }, []);

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast({
          variant: "destructive",
          title: "Authentication required",
          description: "Please sign in to access AI house plans.",
        });
        navigate("/auth");
      }
    };
    
    checkAuth();
  }, [navigate, toast]);

  // Poll for plan status when we have a pending plan
  useEffect(() => {
    if (!currentPlanId || progressStatus === "idle" || progressStatus === "completed") return;

    const roomNames: Record<string, string> = {
      living_room: "Living Room",
      kitchen: "Kitchen",
      master_bedroom: "Master Bedroom",
      bedroom_2: "Bedroom 2",
      bathroom: "Bathroom",
      second_floor: "Second Floor"
    };

    const pollInterval = setInterval(async () => {
      try {
        const { data: plan, error } = await supabase
          .from("architect_plans")
          .select("payment_status, ai_generated_file")
          .eq("id", currentPlanId)
          .single();

        if (error) throw error;

        if (plan.payment_status === "processing") {
          setProgressStatus("waiting_approval");
          setProgressMessage("Waiting for admin to verify payment...");
        } else if (plan.payment_status === "approved") {
          // Check if there's video progress data
          if (plan.ai_generated_file) {
            try {
              const data = JSON.parse(plan.ai_generated_file);
              if (data.type === "video_progress") {
                setProgressStatus("generating");
                setVideoProgress({
                  currentRoom: data.currentRoom,
                  completedRooms: data.completedRooms || [],
                  completedVideos: data.completedVideos || [],
                  totalRooms: data.totalRooms || [],
                  error: data.error
                });
                
                if (data.status === "rate_limited" || data.status === "failed") {
                  setProgressMessage(`Failed at ${roomNames[data.currentRoom] || data.currentRoom}: ${data.error || "Unknown error"}`);
                  setGenerating(false);
                  clearInterval(pollInterval);
                  
                  toast({
                    variant: "destructive",
                    title: `Video generation failed`,
                    description: `Failed at ${roomNames[data.currentRoom] || data.currentRoom}. ${data.error || "Please try again later."}`,
                  });
                  return;
                }
                
                setProgressMessage(`Generating ${roomNames[data.currentRoom] || data.currentRoom}...`);
                return;
              }
            } catch {
              // Not JSON or not video_progress type
            }
          }
          setProgressStatus("generating");
          setProgressMessage("Starting generation...");
        } else if (plan.payment_status === "completed" && plan.ai_generated_file) {
          setProgressStatus("completed");
          setProgressMessage("Ready!");
          setGeneratedPlan(plan.ai_generated_file);
          setVideoProgress(null);
          setGenerating(false);
          clearInterval(pollInterval);
          
          toast({
            title: "Generation complete!",
            description: "Your content is ready to view and download.",
          });
        } else if (plan.payment_status === "rejected") {
          setProgressStatus("idle");
          setVideoProgress(null);
          setGenerating(false);
          clearInterval(pollInterval);
          
          toast({
            variant: "destructive",
            title: "Payment verification failed",
            description: "Please check your UTR number and try again.",
          });
        } else if (plan.payment_status === "failed") {
          setProgressStatus("idle");
          setVideoProgress(null);
          setGenerating(false);
          clearInterval(pollInterval);
          
          toast({
            variant: "destructive",
            title: "Generation failed",
            description: "Please try again or contact support.",
          });
        }
      } catch (error: any) {
        console.error("Error polling plan status:", error);
      }
    }, 1000); // Poll every 1 second for faster feedback

    return () => clearInterval(pollInterval);
  }, [currentPlanId, progressStatus, toast]);

  const handleGeneratePlan = async (type: "2d" | "video") => {
    if (!sqft || !bhk || !facing) {
      toast({
        variant: "destructive",
        title: "Missing information",
        description: "Please fill in all fields",
      });
      return;
    }

    // Validate minimum square footage based on BHK
    // Total sqft = per-floor sqft × number of floors
    const totalSqft = parseInt(sqft) * parseInt(floors);
    const minSqft = parseInt(bhk) * 300; // Minimum ~300 sq ft per bedroom
    if (totalSqft < minSqft) {
      toast({
        variant: "destructive",
        title: "Invalid dimensions",
        description: `A ${bhk} BHK house requires at least ${minSqft} sq ft total. Your total: ${totalSqft} sq ft (${sqft} × ${floors} floors)`,
      });
      return;
    }

    const amount = type === "video" ? 200 : 100;
    setPlanType(type);
    setCurrentAmount(amount);
    setShowPayment(true);
  };

  const handlePaymentConfirmed = () => {
    setShowPayment(false);
    setShowUtrInput(true);
  };

  const handleUtrSubmit = async () => {
    console.log("UTR Submit clicked, utrNumber:", utrNumber);

    const trimmedUtr = utrNumber.trim();

    if (!trimmedUtr) {
      toast({
        variant: "destructive",
        title: "UTR Required",
        description: "Please enter your UTR number",
      });
      return;
    }

    // Validate 12-digit UTR
    if (!/^\d{12}$/.test(trimmedUtr)) {
      toast({
        variant: "destructive",
        title: "Invalid UTR",
        description: "UTR must be exactly 12 digits",
      });
      return;
    }

    if (isSubmittingUtr) return;

    setIsSubmittingUtr(true);
    console.log("Validation passed, proceeding with submission...");

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;
      if (!user) {
        toast({
          variant: "destructive",
          title: "Session expired",
          description: "Please sign in again to submit your UTR.",
        });
        navigate("/auth");
        return;
      }

      // Create plan record with floor configurations
      const { data: planData, error: planError } = await supabase
        .from("architect_plans")
        .insert({
          user_id: user.id,
          sqft: parseInt(sqft),
          bhk: parseInt(bhk),
          facing,
          floors: parseInt(floors),
          payment_status: "processing",
          plan_type: planType,
          amount: currentAmount,
          utr_number: trimmedUtr,
          width: width ? parseFloat(width) : null,
          length: length ? parseFloat(length) : null,
          floor_configurations: floorConfigs.length > 0 ? floorConfigs : null,
          vasthu_config: vasthuConfig.enabled ? vasthuConfig : null,
        } as any)
        .select()
        .single();

      if (planError) {
        console.error("UTR submit insert failed:", planError);
        throw planError;
      }

      console.log("UTR submit insert success, planId:", planData?.id);

      setCurrentPlanId(planData.id);
      setShowUtrInput(false);
      setGenerating(true);
      setProgressStatus("waiting_approval");
      setProgressMessage("UTR submitted. Waiting for admin to verify payment...");

      toast({
        title: "UTR Submitted!",
        description: "Your payment is being verified. You'll be notified once approved.",
      });

      // Send notification to admins (non-blocking)
      try {
        const { data: profile } = await supabase
          .from("profiles")
          .select("full_name, phone")
          .eq("id", user.id)
          .single();

        const { data: notifyData, error: notifyErr } = await supabase.functions.invoke("notify-admin-utr", {
          body: {
            planId: planData.id,
            userName: profile?.full_name || "Unknown User",
            userPhone: profile?.phone || "",
            bhk: parseInt(bhk),
            sqft: parseInt(sqft),
            floors: parseInt(floors),
            facing,
            utrNumber: trimmedUtr,
            amount: currentAmount,
            planType: planType,
            width: width ? parseFloat(width) : null,
            length: length ? parseFloat(length) : null,
            floorConfigurations: floorConfigs.length > 0 ? floorConfigs : null,
            vasthuConfig: vasthuConfig.enabled ? vasthuConfig : null,
          },
        });

        if (notifyErr) {
          console.error("Failed to notify admin:", notifyErr);
        } else {
          console.log("notify-admin-utr result:", notifyData);
        }
      } catch (notifyError) {
        console.error("Failed to notify admin:", notifyError);
      }

      // Bring the progress section into view
      requestAnimationFrame(() => {
        document.getElementById("generation-status")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    } catch (error: any) {
      console.error("UTR submission failed:", error);
      toast({
        variant: "destructive",
        title: "Submission failed",
        description: error?.message || "Something went wrong. Please try again.",
      });
      setGenerating(false);
      setProgressStatus("idle");
    } finally {
      setIsSubmittingUtr(false);
    }
  };

  return (
    <div className="min-h-screen bg-background pb-20">
      <header className="sticky top-0 bg-background/95 backdrop-blur-sm border-b border-border z-40">
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center gap-2">
          <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            <h1 className="text-xl font-bold">AI House Plans</h1>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {/* AI Chat Button */}
            <Button 
              variant={showChat ? "default" : "outline"}
              size="sm" 
              className="gap-1.5"
              onClick={() => setShowChat(!showChat)}
            >
              <MessageCircle className="h-4 w-4" />
              AI Chat
            </Button>
            {/* Features Panel Button */}
            <Sheet open={showFeaturesPanel} onOpenChange={setShowFeaturesPanel}>
              <SheetTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1.5">
                  <BarChart3 className="h-4 w-4" />
                  Stats
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[320px] sm:w-[400px]">
                <SheetHeader>
                  <SheetTitle className="flex items-center gap-2">
                    <BarChart3 className="h-5 w-5 text-primary" />
                    Your Generation Stats
                  </SheetTitle>
                </SheetHeader>
                <div className="mt-6 space-y-6">
                  {/* Stats Cards */}
                  <div className="grid grid-cols-2 gap-4">
                    <Card className="bg-primary/5 border-primary/20">
                      <CardContent className="pt-4 text-center">
                        <Image className="h-8 w-8 mx-auto text-primary mb-2" />
                        <p className="text-3xl font-bold">{userStats.totalPlans}</p>
                        <p className="text-sm text-muted-foreground">Plans Generated</p>
                      </CardContent>
                    </Card>
                    <Card className="bg-primary/5 border-primary/20">
                      <CardContent className="pt-4 text-center">
                        <Video className="h-8 w-8 mx-auto text-primary mb-2" />
                        <p className="text-3xl font-bold">{userStats.totalVideos}</p>
                        <p className="text-sm text-muted-foreground">Videos Generated</p>
                      </CardContent>
                    </Card>
                  </div>

                  {/* Quick Actions */}
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold">Quick Actions</h3>
                    <Button 
                      variant="outline" 
                      className="w-full justify-start gap-2"
                      onClick={() => {
                        setShowFeaturesPanel(false);
                        navigate("/video-status");
                      }}
                    >
                      <ListVideo className="h-4 w-4" />
                      View All Requests
                    </Button>
                  </div>

                  {/* Completed Plans for Replay */}
                  {userStats.completedPlans.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="text-sm font-semibold flex items-center gap-2">
                        <RefreshCw className="h-4 w-4" />
                        Replay / Download
                      </h3>
                      <div className="max-h-[300px] overflow-y-auto space-y-2">
                        {userStats.completedPlans.slice(0, 10).map((plan) => (
                          <Card key={plan.id} className="bg-muted/50">
                            <CardContent className="p-3 flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                {plan.type === "video" ? (
                                  <Video className="h-4 w-4 text-primary" />
                                ) : (
                                  <Image className="h-4 w-4 text-primary" />
                                )}
                                <div>
                                  <p className="text-sm font-medium">{plan.type === "video" ? "Home Video" : "Floor Plan"}</p>
                                  <p className="text-xs text-muted-foreground">
                                    {new Date(plan.createdAt).toLocaleDateString()}
                                  </p>
                                </div>
                              </div>
                              {plan.file && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    if (plan.type === "video") {
                                      try {
                                        const data = JSON.parse(plan.file!);
                                        if (data.videos && data.videos.length > 0) {
                                          window.open(data.videos[0].url, "_blank");
                                        }
                                      } catch {
                                        window.open(plan.file!, "_blank");
                                      }
                                    } else {
                                      window.open(plan.file!, "_blank");
                                    }
                                  }}
                                >
                                  <Play className="h-4 w-4" />
                                </Button>
                              )}
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    </div>
                  )}

                  {loadingStats && (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                  )}

                  {!loadingStats && userStats.completedPlans.length === 0 && (
                    <div className="text-center py-8 text-muted-foreground">
                      <p className="text-sm">No completed generations yet.</p>
                      <p className="text-xs mt-1">Create your first plan to see stats!</p>
                    </div>
                  )}
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
        {/* AI Chat - Collapsible */}
        {showChat && (
          <div className="relative">
            <Button 
              variant="ghost" 
              size="icon" 
              className="absolute -top-2 -right-2 h-6 w-6 rounded-full bg-muted z-10"
              onClick={() => setShowChat(false)}
            >
              <X className="h-3 w-3" />
            </Button>
            <ArchitectChat 
              onPlanGenerate={(plan) => {
                if (plan.sqft) setSqft(plan.sqft.toString());
                if (plan.bhk) setBhk(plan.bhk.toString());
                if (plan.facing) setFacing(plan.facing);
                if (plan.floors) setFloors(plan.floors.toString());
                if (plan.width) setWidth(plan.width.toString());
                if (plan.length) setLength(plan.length.toString());
                if (plan.planType) {
                  setPlanType(plan.planType);
                  setCurrentAmount(plan.planType === "video" ? 200 : 100);
                  setShowPayment(true);
                }
              }}
            />
          </div>
        )}

        {/* Prompt to open chat if not shown */}
        {!showChat && (
          <Card className="bg-gradient-to-r from-primary/5 to-primary/10 border-primary/20 cursor-pointer hover:bg-primary/10 transition-colors" onClick={() => setShowChat(true)}>
            <CardContent className="py-4 flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-primary/20 flex items-center justify-center">
                <MessageCircle className="h-5 w-5 text-primary" />
              </div>
              <div className="flex-1">
                <p className="font-medium">Use AI Chat to generate plans</p>
                <p className="text-sm text-muted-foreground">Describe your dream home in natural language</p>
              </div>
              <Sparkles className="h-5 w-5 text-primary" />
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Generate Your House Plan</CardTitle>
            <CardDescription>
              Get an AI-generated architectural plan for ₹100
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="sqft">Square Feet (SFT)</Label>
              <Input
                id="sqft"
                type="number"
                placeholder={width && length ? "Auto-calculated" : "Enter square feet"}
                value={sqft}
                onChange={(e) => setSqft(e.target.value)}
                disabled={!!(width && length)}
              />
              {width && length && sqft && (
                <p className="text-xs text-muted-foreground">
                  ✓ Auto-calculated: {width} × {length} = {sqft} sq ft
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="width">Width (ft) <span className="text-muted-foreground text-xs">Optional</span></Label>
                <Input
                  id="width"
                  type="number"
                  placeholder="Enter width"
                  value={width}
                  onChange={(e) => setWidth(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="length">Length (ft) <span className="text-muted-foreground text-xs">Optional</span></Label>
                <Input
                  id="length"
                  type="number"
                  placeholder="Enter length"
                  value={length}
                  onChange={(e) => setLength(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="bhk">BHK</Label>
              <Select value={bhk} onValueChange={setBhk}>
                <SelectTrigger>
                  <SelectValue placeholder="Select BHK" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1 BHK</SelectItem>
                  <SelectItem value="2">2 BHK</SelectItem>
                  <SelectItem value="3">3 BHK</SelectItem>
                  <SelectItem value="4">4 BHK</SelectItem>
                  <SelectItem value="5">5+ BHK</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="floors">Number of Floors</Label>
              <Select value={floors} onValueChange={setFloors}>
                <SelectTrigger>
                  <SelectValue placeholder="Select floors" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1 Floor (Ground)</SelectItem>
                  <SelectItem value="2">2 Floors (G+1)</SelectItem>
                  <SelectItem value="3">3 Floors (G+2)</SelectItem>
                  <SelectItem value="4">4 Floors (G+3)</SelectItem>
                  <SelectItem value="5">5 Floors (G+4)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="facing">Direction</Label>
              <Select value={facing} onValueChange={setFacing}>
                <SelectTrigger>
                  <SelectValue placeholder="Select facing direction" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="north">North</SelectItem>
                  <SelectItem value="northeast">Northeast</SelectItem>
                  <SelectItem value="east">East</SelectItem>
                  <SelectItem value="southeast">Southeast</SelectItem>
                  <SelectItem value="south">South</SelectItem>
                  <SelectItem value="southwest">Southwest</SelectItem>
                  <SelectItem value="west">West</SelectItem>
                  <SelectItem value="northwest">Northwest</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Floor-by-Floor Configuration */}
            {parseInt(floors) > 0 && (
              <div className="pt-4 border-t">
                <FloorConfiguration 
                  floors={parseInt(floors)} 
                  totalBhk={parseInt(bhk) || 0}
                  onConfigChange={handleFloorConfigChange}
                />
              </div>
            )}

            {/* Vastu Suggestions */}
            {facing && (
              <Card className="bg-muted/50 border-primary/20">
                <CardContent className="pt-4 space-y-2">
                  <h3 className="font-semibold text-sm flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary" />
                    Vastu Tips for {facing.charAt(0).toUpperCase() + facing.slice(1)} Facing
                  </h3>
                  <div className="text-xs text-muted-foreground space-y-1">
                    {facing === "north" && (
                      <>
                        <p>• Place living room in north or northeast</p>
                        <p>• Kitchen in southeast corner</p>
                        <p>• Master bedroom in southwest</p>
                        <p>• Keep north side open and clutter-free</p>
                      </>
                    )}
                    {facing === "northeast" && (
                      <>
                        <p>• Most auspicious direction for main entrance</p>
                        <p>• Place pooja room in northeast corner</p>
                        <p>• Kitchen in southeast, avoid northeast</p>
                        <p>• Keep northeast area light and open</p>
                      </>
                    )}
                    {facing === "east" && (
                      <>
                        <p>• Main door in east brings prosperity</p>
                        <p>• Place study room in east or northeast</p>
                        <p>• Kitchen in southeast corner</p>
                        <p>• Windows on east side for morning sunlight</p>
                      </>
                    )}
                    {facing === "southeast" && (
                      <>
                        <p>• Ideal for kitchen placement</p>
                        <p>• Avoid bedrooms in southeast</p>
                        <p>• Keep heavy furniture in southwest</p>
                        <p>• Ensure good ventilation</p>
                      </>
                    )}
                    {facing === "south" && (
                      <>
                        <p>• Place master bedroom in southwest</p>
                        <p>• Kitchen in southeast corner</p>
                        <p>• Living room in south or west</p>
                        <p>• Keep south wall higher or thicker</p>
                      </>
                    )}
                    {facing === "southwest" && (
                      <>
                        <p>• Best for master bedroom location</p>
                        <p>• Avoid main entrance if possible</p>
                        <p>• Keep this area heavy with storage</p>
                        <p>• Place safe or valuables here</p>
                      </>
                    )}
                    {facing === "west" && (
                      <>
                        <p>• Suitable for children's room</p>
                        <p>• Place dining area in west</p>
                        <p>• Kitchen in southeast or northwest</p>
                        <p>• Good for balcony or terrace</p>
                      </>
                    )}
                    {facing === "northwest" && (
                      <>
                        <p>• Ideal for guest room location</p>
                        <p>• Place bathroom in northwest</p>
                        <p>• Suitable for vehicles/garage</p>
                        <p>• Keep this area lighter than southwest</p>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}

            <div className="pt-4 border-t space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Architectural Floor Plan</span>
                  <span className="text-lg font-semibold">₹100</span>
                </div>
                <Button 
                  className="w-full gap-2" 
                  size="lg"
                  onClick={() => handleGeneratePlan("2d")}
                  disabled={generating}
                  variant="outline"
                >
                  <Sparkles className="h-4 w-4" />
                  {generating ? "Generating..." : "Generate Plan"}
                </Button>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Home Video Tour</span>
                  <span className="text-lg font-semibold">₹200</span>
                </div>
                <Button 
                  className="w-full gap-2" 
                  size="lg"
                  onClick={() => handleGeneratePlan("video")}
                  disabled={generating}
                >
                  <Video className="h-4 w-4" />
                  {generating ? "Generating..." : "Generate Home Video"}
                </Button>
              </div>
            </div>

            {/* Progress Indicator */}
            {(progressStatus === "waiting_approval" || progressStatus === "generating") && (
              <div className="pt-4 border-t space-y-4">
                <Card className="bg-muted/50">
                  <CardContent className="pt-6 space-y-4">
                    <div className="flex items-center gap-3">
                      <div className="relative">
                        <Loader2 className="h-8 w-8 text-primary animate-spin" />
                      </div>
                      <div className="flex-1">
                        <h3 className="font-semibold text-lg">
                          {progressStatus === "waiting_approval" ? "Verifying Payment" : "Generating"}
                        </h3>
                        <p className="text-sm text-muted-foreground">{progressMessage}</p>
                      </div>
                    </div>
                    
                    {/* Per-room progress for video generation */}
                    {videoProgress && videoProgress.totalRooms.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">Room Progress</span>
                          <span className="font-medium">{videoProgress.completedRooms.length}/{videoProgress.totalRooms.length}</span>
                        </div>
                        <Progress 
                          value={(videoProgress.completedRooms.length / videoProgress.totalRooms.length) * 100} 
                          className="h-2"
                        />
                        <div className="grid gap-1.5 mt-3">
                          {videoProgress.totalRooms.map((room) => {
                            const roomNames: Record<string, string> = {
                              living_room: "Living Room",
                              kitchen: "Kitchen",
                              master_bedroom: "Master Bedroom",
                              bedroom_2: "Bedroom 2",
                              bathroom: "Bathroom",
                              second_floor: "Second Floor"
                            };
                            const isCompleted = videoProgress.completedRooms.includes(room);
                            const isCurrent = videoProgress.currentRoom === room;
                            const hasFailed = isCurrent && videoProgress.error;
                            
                            return (
                              <div key={room} className="flex items-center gap-2 text-sm">
                                {isCompleted ? (
                                  <div className="h-4 w-4 rounded-full bg-green-500 flex items-center justify-center">
                                    <svg className="h-3 w-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                    </svg>
                                  </div>
                                ) : hasFailed ? (
                                  <div className="h-4 w-4 rounded-full bg-destructive flex items-center justify-center">
                                    <svg className="h-3 w-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                  </div>
                                ) : isCurrent ? (
                                  <Loader2 className="h-4 w-4 text-primary animate-spin" />
                                ) : (
                                  <div className="h-4 w-4 rounded-full border-2 border-muted" />
                                )}
                                <span className={
                                  isCompleted ? "text-green-600 dark:text-green-400" :
                                  hasFailed ? "text-destructive font-medium" :
                                  isCurrent ? "text-foreground font-medium" : 
                                  "text-muted-foreground"
                                }>
                                  {roomNames[room] || room}
                                  {isCurrent && !hasFailed && " (generating...)"}
                                  {hasFailed && " (failed)"}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                        
                        {/* Display completed room videos in real-time */}
                        {videoProgress.completedVideos && videoProgress.completedVideos.length > 0 && (
                          <div className="mt-4 space-y-4">
                            <h4 className="text-sm font-medium text-green-600 dark:text-green-400">
                              Completed Videos ({videoProgress.completedVideos.length}/{videoProgress.totalRooms.length})
                            </h4>
                            {videoProgress.completedVideos.map((video, index) => {
                              const roomDisplayNames: Record<string, string> = {
                                living_room: "Living Room",
                                kitchen: "Kitchen",
                                master_bedroom: "Master Bedroom",
                                bedroom_2: "Bedroom 2",
                                bathroom: "Bathroom",
                                second_floor: "Second Floor"
                              };
                              return (
                                <div key={index} className="space-y-2">
                                  <h5 className="text-xs font-medium">{roomDisplayNames[video.name] || video.name}</h5>
                                  <div className="relative w-full aspect-video bg-muted rounded-lg overflow-hidden border">
                                    <video 
                                      src={video.url} 
                                      controls
                                      className="w-full h-full object-contain"
                                    />
                                  </div>
                                  <Button 
                                    onClick={() => {
                                      const a = document.createElement('a');
                                      a.href = video.url;
                                      a.download = `${video.name}-${bhk}BHK-${sqft}sqft.mp4`;
                                      a.click();
                                    }}
                                    className="w-full gap-2"
                                    variant="outline"
                                    size="sm"
                                  >
                                    <Download className="h-4 w-4" />
                                    Download {roomDisplayNames[video.name] || video.name}
                                  </Button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                        
                        {videoProgress.error && (
                          <div className="mt-2 p-2 bg-destructive/10 border border-destructive/20 rounded text-sm text-destructive">
                            {videoProgress.error}
                          </div>
                        )}
                      </div>
                    )}
                    
                    {/* Default progress for non-video */}
                    {!videoProgress && (
                      <>
                        <Progress 
                          value={progressStatus === "waiting_approval" ? 33 : 66} 
                          className="h-2"
                        />
                        
                        <div className="space-y-2 text-sm">
                          <div className="flex items-center gap-2">
                            {progressStatus === "waiting_approval" ? (
                              <Loader2 className="h-4 w-4 text-primary animate-spin" />
                            ) : (
                              <div className="h-4 w-4 rounded-full bg-primary flex items-center justify-center">
                                <div className="h-2 w-2 rounded-full bg-primary-foreground" />
                              </div>
                            )}
                            <span className={progressStatus === "waiting_approval" ? "text-foreground font-medium" : "text-muted-foreground"}>
                              Payment verification
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            {progressStatus === "generating" ? (
                              <Loader2 className="h-4 w-4 text-primary animate-spin" />
                            ) : (
                              <div className="h-4 w-4 rounded-full border-2 border-muted" />
                            )}
                            <span className={progressStatus === "generating" ? "text-foreground font-medium" : "text-muted-foreground"}>
                              AI generation
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="h-4 w-4 rounded-full border-2 border-muted" />
                            <span className="text-muted-foreground">Ready to download</span>
                          </div>
                        </div>
                      </>
                    )}

                    <div className="bg-background rounded-lg p-3 border">
                      <div className="flex items-start gap-2">
                        <Clock className="h-4 w-4 text-muted-foreground mt-0.5" />
                        <div className="text-xs text-muted-foreground">
                          <p className="font-medium mb-1">Estimated time:</p>
                          <p>
                            {progressStatus === "waiting_approval" 
                              ? "Waiting for admin approval (usually within 5 minutes)"
                              : videoProgress 
                                ? `Each room takes 1-3 minutes. Total: ${videoProgress.totalRooms.length * 2} min approx.`
                                : "AI is generating your content (15-30 seconds)"}
                          </p>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            {generatedPlan && (
              <div className="pt-4 border-t space-y-4">
                <h3 className="font-semibold">
                  {(() => {
                    try {
                      const data = JSON.parse(generatedPlan);
                      return data.type === "home_video" ? "Your Generated Home Video:" : "Your Generated Floor Plans:";
                    } catch {
                      return "Your Generated Floor Plans:";
                    }
                  })()}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {bhk} BHK • {sqft} sq ft • {facing} Facing • {floors} Floor(s)
                </p>
                {(() => {
                  try {
                    const data = JSON.parse(generatedPlan);
                    
                    // Handle home video collection format (individual room videos)
                    if (data.type === "home_video_collection" && data.videos && Array.isArray(data.videos)) {
                      const roomNames: Record<string, string> = {
                        living_room: "Living Room",
                        kitchen: "Kitchen",
                        master_bedroom: "Master Bedroom",
                        bedroom_2: "Bedroom 2",
                        bathroom: "Bathroom",
                        second_floor: "Second Floor"
                      };
                      
                      return (
                        <div className="space-y-6">
                          <p className="text-sm text-muted-foreground text-center">
                            {data.totalVideos} room videos generated (8 seconds each)
                          </p>
                          {data.videos.map((video: { name: string; url: string }, index: number) => (
                            <div key={index} className="space-y-2">
                              <h4 className="text-sm font-medium">{roomNames[video.name] || video.name}</h4>
                              <div className="relative w-full aspect-video bg-muted rounded-lg overflow-hidden border">
                                <video 
                                  src={video.url} 
                                  controls
                                  className="w-full h-full object-contain"
                                />
                              </div>
                              <Button 
                                onClick={() => {
                                  const a = document.createElement('a');
                                  a.href = video.url;
                                  a.download = `${video.name}-${bhk}BHK-${sqft}sqft.mp4`;
                                  a.click();
                                }}
                                className="w-full gap-2"
                                variant="outline"
                                size="sm"
                              >
                                <Download className="h-4 w-4" />
                                Download {roomNames[video.name] || video.name}
                              </Button>
                            </div>
                          ))}
                          
                          <Button 
                            onClick={resetForm}
                            className="w-full gap-2"
                          >
                            <Sparkles className="h-4 w-4" />
                            Generate New Plan
                          </Button>
                        </div>
                      );
                    }
                    
                    // Handle single home video format (legacy)
                    if (data.type === "home_video" && data.videoUrl) {
                      return (
                        <div className="space-y-4">
                          <div className="relative w-full aspect-video bg-muted rounded-lg overflow-hidden">
                            <video 
                              src={data.videoUrl} 
                              controls
                              className="w-full h-full object-contain"
                            />
                          </div>
                          <Button 
                            onClick={() => {
                              const a = document.createElement('a');
                              a.href = data.videoUrl;
                              a.download = `home-video-${bhk}BHK-${sqft}sqft.mp4`;
                              a.click();
                            }}
                            className="w-full gap-2"
                            variant="outline"
                          >
                            <Download className="h-4 w-4" />
                            Download Home Video
                          </Button>
                          <Button 
                            onClick={resetForm}
                            className="w-full gap-2"
                          >
                            <Sparkles className="h-4 w-4" />
                            Generate New Plan
                          </Button>
                        </div>
                      );
                    }
                    
                    // New format with multiple floor plans
                    if (data.floorPlans && Array.isArray(data.floorPlans)) {
                      const floorNames = data.floorNames || ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor', 'Fourth Floor'];
                      return (
                        <div className="space-y-6">
                          {data.floorPlans.map((imageUrl: string, index: number) => (
                            <div key={index} className="space-y-2">
                              <div className="flex items-center justify-between">
                                <h4 className="text-sm font-medium">{floorNames[index]}</h4>
                                {index < data.floorPlans.length - 1 && (
                                  <span className="text-xs text-muted-foreground">↕ Connected by stairs</span>
                                )}
                              </div>
                              <div className="relative w-full aspect-square bg-muted rounded-lg overflow-hidden border">
                                <img 
                                  src={imageUrl} 
                                  alt={`${floorNames[index]} plan`}
                                  className="w-full h-full object-contain"
                                />
                              </div>
                              <Button 
                                onClick={() => {
                                  const a = document.createElement('a');
                                  a.href = imageUrl;
                                  a.download = `${floorNames[index].toLowerCase().replace(' ', '-')}-${bhk}BHK-${sqft}sqft.png`;
                                  a.click();
                                }}
                                className="w-full gap-2"
                                variant="outline"
                                size="sm"
                              >
                                <Download className="h-4 w-4" />
                                Download {floorNames[index]}
                              </Button>
                              {index < data.floorPlans.length - 1 && (
                                <div className="flex justify-center py-2">
                                  <div className="flex flex-col items-center text-muted-foreground">
                                    <div className="w-px h-4 bg-border" />
                                    <span className="text-xs px-2 py-1 bg-muted rounded">Stairs</span>
                                    <div className="w-px h-4 bg-border" />
                                  </div>
                                </div>
                              )}
                            </div>
                          ))}
                          
                          <Button 
                            onClick={() => {
                              data.floorPlans.forEach((imageUrl: string, index: number) => {
                                const a = document.createElement('a');
                                a.href = imageUrl;
                                a.download = `${floorNames[index].toLowerCase().replace(' ', '-')}-${bhk}BHK-${sqft}sqft.png`;
                                a.click();
                              });
                            }}
                            className="w-full gap-2"
                            variant="outline"
                          >
                            <Download className="h-4 w-4" />
                            Download All Floor Plans
                          </Button>
                          
                          <Button 
                            onClick={resetForm}
                            className="w-full gap-2"
                          >
                            <Sparkles className="h-4 w-4" />
                            Generate New Plan
                          </Button>
                        </div>
                      );
                    }
                    
                    // Old format with single floorPlan
                    if (data.floorPlan) {
                      return (
                        <div className="space-y-4">
                          <div className="space-y-2">
                            <h4 className="text-sm font-medium">Floor Plan</h4>
                            <div className="relative w-full aspect-square bg-muted rounded-lg overflow-hidden">
                              <img 
                                src={data.floorPlan} 
                                alt="Floor plan"
                                className="w-full h-full object-contain"
                              />
                            </div>
                          </div>
                          <Button 
                            onClick={() => {
                              const a = document.createElement('a');
                              a.href = data.floorPlan;
                              a.download = `floor-plan-${bhk}BHK-${sqft}sqft.png`;
                              a.click();
                            }}
                            className="w-full gap-2"
                            variant="outline"
                          >
                            <Download className="h-4 w-4" />
                            Download Floor Plan
                          </Button>
                          <Button 
                            onClick={resetForm}
                            className="w-full gap-2"
                          >
                            <Sparkles className="h-4 w-4" />
                            Generate New Plan
                          </Button>
                        </div>
                      );
                    }
                    
                    throw new Error("Unknown format");
                  } catch {
                    // Fallback for old single image format (raw base64/url)
                    return (
                      <>
                        <div className="relative w-full aspect-square bg-muted rounded-lg overflow-hidden">
                          <img 
                            src={generatedPlan} 
                            alt="Generated house plan"
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <Button 
                          onClick={() => {
                            const a = document.createElement('a');
                            a.href = generatedPlan;
                            a.download = `house-plan-${bhk}BHK-${sqft}sqft.png`;
                            a.click();
                          }}
                          className="w-full gap-2"
                          variant="outline"
                        >
                          <Download className="h-4 w-4" />
                          Download
                        </Button>
                        <Button 
                          onClick={resetForm}
                          className="w-full gap-2"
                        >
                          <Sparkles className="h-4 w-4" />
                          Generate New Plan
                        </Button>
                      </>
                    );
                  }
                })()}
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      {/* Payment QR Dialog */}
      <Dialog open={showPayment} onOpenChange={setShowPayment}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Scan to Pay ₹{currentAmount}</DialogTitle>
            <DialogDescription>
              Pay for {planType === "video" ? "Home Video Tour" : "Floor Plan"} generation
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center space-y-4 py-4">
            <img 
              src={currentAmount === 200 ? paymentQr200 : paymentQr100} 
              alt="Payment QR Code" 
              className="w-64 h-64 rounded-lg border"
            />
            <p className="text-sm text-muted-foreground text-center">
              Scan the QR code with any UPI app to pay
            </p>
            <Button onClick={handlePaymentConfirmed} className="w-full">
              I've Completed Payment
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* UTR Input Dialog */}
      <Dialog open={showUtrInput} onOpenChange={setShowUtrInput}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Enter UTR Number</DialogTitle>
            <DialogDescription>
              Enter the 12-digit UTR number from your payment confirmation
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col space-y-4 py-4">
            <div className="bg-muted/50 rounded-lg p-4 space-y-2">
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Plan Type:</span>
                <span className="text-sm font-medium">{planType === "video" ? "Home Video Tour" : "2D Floor Plan"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Amount:</span>
                <span className="text-sm font-medium">₹{currentAmount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">BHK:</span>
                <span className="text-sm font-medium">{bhk} BHK</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Area:</span>
                <span className="text-sm font-medium">{sqft} sq ft × {floors} floor(s)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Facing:</span>
                <span className="text-sm font-medium">{facing}</span>
              </div>
            </div>
            <Input
              placeholder="Enter 12-digit UTR number"
              value={utrNumber}
              onChange={(e) => setUtrNumber(e.target.value)}
            />
            <p className="text-xs text-muted-foreground text-center">
              You can find the UTR number in your payment confirmation message or UPI app transaction history
            </p>
            <Button 
              onClick={handleUtrSubmit} 
              className="w-full"
              disabled={isSubmittingUtr || !/^\d{12}$/.test(utrNumber.trim())}
            >
              {isSubmittingUtr ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Submitting...
                </>
              ) : (
                "Submit UTR"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <NavigationBar />
    </div>
  );
};

export default Architect;
