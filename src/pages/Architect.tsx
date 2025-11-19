import { NavigationBar } from "@/components/NavigationBar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ArrowLeft, Sparkles, Download } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import paymentQR100 from "@/assets/payment-qr-100.jpeg";
import paymentQR200 from "@/assets/payment-qr-200.jpeg";

const Architect = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [sqft, setSqft] = useState("");
  const [bhk, setBhk] = useState("");
  const [facing, setFacing] = useState("");
  const [floors, setFloors] = useState("1");
  const [showPayment, setShowPayment] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generatedPlan, setGeneratedPlan] = useState("");
  const [currentPlanId, setCurrentPlanId] = useState<string | null>(null);
  const [utrNumber, setUtrNumber] = useState("");
  const [showUtrInput, setShowUtrInput] = useState(false);
  const [planType, setPlanType] = useState<"2d" | "3d">("2d");
  const [currentAmount, setCurrentAmount] = useState(100);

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

  const handleGeneratePlan = async (type: "2d" | "3d") => {
    if (!sqft || !bhk || !facing || !floors) {
      toast({
        variant: "destructive",
        title: "Missing information",
        description: "Please fill in all fields",
      });
      return;
    }

    // Validate minimum square footage based on BHK
    const minSqft = parseInt(bhk) * 300; // Minimum ~300 sq ft per bedroom
    if (parseInt(sqft) < minSqft) {
      toast({
        variant: "destructive",
        title: "Invalid dimensions",
        description: `A ${bhk} BHK house requires at least ${minSqft} square feet`,
      });
      return;
    }

    const amount = type === "3d" ? 200 : 100;
    setPlanType(type);
    setCurrentAmount(amount);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      // Create plan record
      const { data: planData, error: planError } = await supabase
        .from("architect_plans")
        .insert({
          user_id: user.id,
          sqft: parseInt(sqft),
          bhk: parseInt(bhk),
          facing,
          floors: parseInt(floors),
          payment_status: "pending",
          plan_type: type,
          amount,
        })
        .select()
        .single();

      if (planError) throw planError;

      setCurrentPlanId(planData.id);
      setShowPayment(true);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message,
      });
    }
  };

  const handlePaymentConfirmed = () => {
    setShowPayment(false);
    setShowUtrInput(true);
  };

  const handleUtrSubmit = async () => {
    if (utrNumber.length !== 12 || !/^\d{12}$/.test(utrNumber)) {
      toast({
        variant: "destructive",
        title: "Invalid UTR",
        description: "Please enter a valid 12-digit UTR number",
      });
      return;
    }

    if (!currentPlanId) return;

    setShowUtrInput(false);
    setGenerating(true);

    toast({
      title: "UTR submitted successfully",
      description: "Your request is pending admin approval. You'll be notified once approved.",
    });

    try {
      // Update UTR number and mark as processing (waiting for admin approval)
      const { error: updateError } = await supabase
        .from("architect_plans")
        .update({ 
          utr_number: utrNumber,
          payment_status: "processing" // Admin will approve/reject this
        })
        .eq("id", currentPlanId);

      if (updateError) throw updateError;

      // Send notification to admins
      try {
        const { data: { user } } = await supabase.auth.getUser();
        const { data: profile } = await supabase
          .from('profiles')
          .select('full_name, phone')
          .eq('id', user?.id)
          .single();

        await supabase.functions.invoke('notify-admin-utr', {
          body: {
            planId: currentPlanId,
            userName: profile?.full_name || 'Unknown User',
            userPhone: profile?.phone || '',
            bhk: parseInt(bhk),
            sqft: parseInt(sqft),
            floors: parseInt(floors),
            facing,
            utrNumber,
            amount: currentAmount,
          }
        });
      } catch (notifyError) {
        console.error('Failed to notify admin:', notifyError);
        // Don't fail the whole operation if notification fails
      }

      toast({
        title: "Request submitted",
        description: "Your plan will be generated after admin verification of payment. Admin has been notified.",
      });

      // Reset form
      setSqft("");
      setBhk("");
      setFacing("");
      setCurrentPlanId(null);
      setUtrNumber("");
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Submission failed",
        description: error.message,
      });
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="min-h-screen bg-background pb-20">
      <header className="sticky top-0 bg-background/95 backdrop-blur-sm border-b border-border z-40">
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            <h1 className="text-xl font-bold">AI House Plans</h1>
          </div>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 py-6">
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
                placeholder="Enter square feet"
                value={sqft}
                onChange={(e) => setSqft(e.target.value)}
              />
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
              <Label htmlFor="facing">Direction</Label>
              <Select value={facing} onValueChange={setFacing}>
                <SelectTrigger>
                  <SelectValue placeholder="Select facing direction" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="north">North</SelectItem>
                  <SelectItem value="south">South</SelectItem>
                  <SelectItem value="east">East</SelectItem>
                  <SelectItem value="west">West</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="floors">Number of Floors</Label>
              <Select value={floors} onValueChange={setFloors}>
                <SelectTrigger id="floors">
                  <SelectValue placeholder="Select number of floors" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1 Floor (Ground)</SelectItem>
                  <SelectItem value="2">2 Floors (G+1)</SelectItem>
                  <SelectItem value="3">3 Floors (G+2)</SelectItem>
                  <SelectItem value="4">4 Floors (G+3)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="pt-4 border-t space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">2D Floor Plan</span>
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
                  {generating ? "Generating..." : "Generate 2D Plan"}
                </Button>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">3D Rendering</span>
                  <span className="text-lg font-semibold">₹200</span>
                </div>
                <Button 
                  className="w-full gap-2" 
                  size="lg"
                  onClick={() => handleGeneratePlan("3d")}
                  disabled={generating}
                >
                  <Sparkles className="h-4 w-4" />
                  {generating ? "Generating..." : "Generate 3D Plan"}
                </Button>
              </div>
            </div>

            {generatedPlan && (
              <div className="pt-4 border-t space-y-4">
                <h3 className="font-semibold">Your Generated Plans:</h3>
                <p className="text-sm text-muted-foreground">
                  {bhk} BHK • {sqft} sq ft per floor • {floors} floor(s) • {facing} Facing
                </p>
                {(() => {
                  try {
                    const images = JSON.parse(generatedPlan);
                    return (
                      <div className="space-y-4">
                        <div className="space-y-2">
                          <h4 className="text-sm font-medium">Floor Plan</h4>
                          <div className="relative w-full aspect-square bg-muted rounded-lg overflow-hidden">
                            <img 
                              src={images.floorPlan} 
                              alt="Floor plan"
                              className="w-full h-full object-contain"
                            />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <h4 className="text-sm font-medium">Exterior View</h4>
                          <div className="relative w-full aspect-square bg-muted rounded-lg overflow-hidden">
                            <img 
                              src={images.exterior} 
                              alt="Exterior view"
                              className="w-full h-full object-contain"
                            />
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <Button 
                            onClick={() => {
                              const a = document.createElement('a');
                              a.href = images.floorPlan;
                              a.download = `floor-plan-${bhk}BHK-${sqft}sqft.png`;
                              a.click();
                            }}
                            className="flex-1 gap-2"
                            variant="outline"
                          >
                            <Download className="h-4 w-4" />
                            Floor Plan
                          </Button>
                          <Button 
                            onClick={() => {
                              const a = document.createElement('a');
                              a.href = images.exterior;
                              a.download = `exterior-${bhk}BHK-${sqft}sqft.png`;
                              a.click();
                            }}
                            className="flex-1 gap-2"
                            variant="outline"
                          >
                            <Download className="h-4 w-4" />
                            Exterior
                          </Button>
                        </div>
                      </div>
                    );
                  } catch {
                    // Fallback for old single image format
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
                      </>
                    );
                  }
                })()}
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      {/* Payment Dialog */}
      <Dialog open={showPayment} onOpenChange={setShowPayment}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Complete Payment</DialogTitle>
            <DialogDescription>
              Scan the QR code to pay ₹100 via any UPI app
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center space-y-4 py-4">
            <img 
              src={planType === "3d" ? paymentQR200 : paymentQR100} 
              alt="Payment QR Code" 
              className="w-64 h-64 object-contain rounded-lg border"
            />
            <div className="text-center space-y-2">
              <p className="text-sm font-medium">UPI ID: santhoshreddy01600@okicici</p>
              <p className="text-xs text-muted-foreground">Amount: ₹{currentAmount}</p>
              <p className="text-xs text-muted-foreground">Plan Type: {planType === "3d" ? "3D Rendering" : "2D Floor Plan"}</p>
            </div>
            <Button 
              className="w-full" 
              onClick={handlePaymentConfirmed}
            >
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
              Please enter the 12-digit UTR number from your payment confirmation
            </DialogDescription>
          </DialogHeader>
          
          <div className="flex flex-col gap-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="utr">UTR Number</Label>
              <Input
                id="utr"
                placeholder="Enter 12-digit UTR"
                value={utrNumber}
                onChange={(e) => setUtrNumber(e.target.value.replace(/\D/g, "").slice(0, 12))}
                maxLength={12}
                className="text-center text-lg tracking-wider"
              />
              <p className="text-xs text-muted-foreground text-center">
                {utrNumber.length}/12 digits
              </p>
            </div>
          </div>

          <Button 
            onClick={handleUtrSubmit} 
            className="w-full"
            size="lg"
            disabled={utrNumber.length !== 12}
          >
            Generate Plan
          </Button>
        </DialogContent>
      </Dialog>

      <NavigationBar />
    </div>
  );
};

export default Architect;
