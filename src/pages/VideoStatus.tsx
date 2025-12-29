import { NavigationBar } from "@/components/NavigationBar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ArrowLeft, Video, Download, Loader2, Clock, CheckCircle2, XCircle, RefreshCw } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

interface VideoRequest {
  id: string;
  sqft: number;
  bhk: number;
  facing: string;
  floors: number;
  plan_type: string;
  payment_status: string;
  created_at: string;
  ai_generated_file: string | null;
}

interface VideoProgress {
  currentRoom: string | null;
  completedRooms: string[];
  completedVideos: { name: string; url: string }[];
  totalRooms: string[];
  error?: string;
  status?: string;
}

interface VideoCollection {
  videos: { name: string; url: string }[];
  type: string;
  totalVideos: number;
  generatedAt: string;
}

const roomNames: Record<string, string> = {
  living_room: "Living Room",
  kitchen: "Kitchen",
  master_bedroom: "Master Bedroom",
  bedroom_2: "Bedroom 2",
  bathroom: "Bathroom",
  second_floor: "Second Floor"
};

const VideoStatus = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [requests, setRequests] = useState<VideoRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchRequests = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        navigate("/auth");
        return;
      }

      const { data, error } = await supabase
        .from("architect_plans")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (error) throw error;
      setRequests(data || []);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Failed to load requests",
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRequests();

    // Poll for updates every 2 seconds
    const interval = setInterval(fetchRequests, 2000);
    return () => clearInterval(interval);
  }, []);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "pending":
        return <Badge variant="secondary">Pending Payment</Badge>;
      case "processing":
        return <Badge variant="outline" className="border-yellow-500 text-yellow-600">Verifying Payment</Badge>;
      case "approved":
        return <Badge variant="outline" className="border-blue-500 text-blue-600">Generating</Badge>;
      case "completed":
        return <Badge className="bg-green-500">Completed</Badge>;
      case "rejected":
        return <Badge variant="destructive">Rejected</Badge>;
      case "failed":
        return <Badge variant="destructive">Failed</Badge>;
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  const parseProgress = (request: VideoRequest): { progress: VideoProgress | null; collection: VideoCollection | null } => {
    if (!request.ai_generated_file) return { progress: null, collection: null };

    try {
      const data = JSON.parse(request.ai_generated_file);
      if (data.type === "video_progress") {
        return { progress: data as VideoProgress, collection: null };
      }
      if (data.type === "home_video_collection") {
        return { progress: null, collection: data as VideoCollection };
      }
    } catch {
      // Not JSON
    }
    return { progress: null, collection: null };
  };

  const getProgressPercentage = (request: VideoRequest): number => {
    const { progress, collection } = parseProgress(request);
    if (collection) return 100;
    if (progress && progress.totalRooms.length > 0) {
      return (progress.completedRooms.length / progress.totalRooms.length) * 100;
    }
    if (request.payment_status === "processing") return 25;
    if (request.payment_status === "approved") return 50;
    return 0;
  };

  return (
    <div className="min-h-screen bg-background pb-20">
      <header className="sticky top-0 bg-background/95 backdrop-blur-sm border-b border-border z-40">
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate("/architect")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex items-center gap-2">
            <Video className="h-5 w-5 text-primary" />
            <h1 className="text-xl font-bold">Generation Status</h1>
          </div>
          <Button variant="ghost" size="icon" onClick={fetchRequests} className="ml-auto">
            <RefreshCw className="h-5 w-5" />
          </Button>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 py-6 space-y-4">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : requests.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <Video className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="font-semibold text-lg mb-2">No requests yet</h3>
              <p className="text-muted-foreground mb-4">Generate your first house plan or video tour</p>
              <Button onClick={() => navigate("/architect")}>
                Create New Plan
              </Button>
            </CardContent>
          </Card>
        ) : (
          requests.map((request) => {
            const { progress, collection } = parseProgress(request);
            const progressPercent = getProgressPercentage(request);

            return (
              <Card key={request.id} className="overflow-hidden">
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between">
                    <div>
                      <CardTitle className="text-base">
                        {request.bhk} BHK • {request.sqft} sq ft • {request.floors} Floor{request.floors > 1 ? 's' : ''}
                      </CardTitle>
                      <CardDescription className="capitalize">
                        {request.facing} facing • {request.plan_type === "video" ? "Home Video" : "2D Plan"}
                      </CardDescription>
                    </div>
                    {getStatusBadge(request.payment_status)}
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Progress bar */}
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Progress</span>
                      <span>{Math.round(progressPercent)}%</span>
                    </div>
                    <Progress value={progressPercent} className="h-2" />
                  </div>

                  {/* Per-room progress */}
                  {progress && progress.totalRooms.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-muted-foreground">
                        Room Progress ({progress.completedRooms.length}/{progress.totalRooms.length})
                      </div>
                      <div className="grid gap-1.5">
                        {progress.totalRooms.map((room) => {
                          const isCompleted = progress.completedRooms.includes(room);
                          const isCurrent = progress.currentRoom === room;
                          const hasFailed = isCurrent && progress.error;

                          return (
                            <div key={room} className="flex items-center gap-2 text-sm">
                              {isCompleted ? (
                                <CheckCircle2 className="h-4 w-4 text-green-500" />
                              ) : hasFailed ? (
                                <XCircle className="h-4 w-4 text-destructive" />
                              ) : isCurrent ? (
                                <Loader2 className="h-4 w-4 text-primary animate-spin" />
                              ) : (
                                <div className="h-4 w-4 rounded-full border-2 border-muted" />
                              )}
                              <span className={
                                isCompleted ? "text-green-600 dark:text-green-400" :
                                hasFailed ? "text-destructive" :
                                isCurrent ? "font-medium" : 
                                "text-muted-foreground"
                              }>
                                {roomNames[room] || room}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {/* Show completed videos inline */}
                      {progress.completedVideos && progress.completedVideos.length > 0 && (
                        <div className="mt-3 space-y-2">
                          {progress.completedVideos.map((video, idx) => (
                            <div key={idx} className="flex items-center justify-between p-2 bg-muted rounded-lg">
                              <span className="text-sm font-medium">{roomNames[video.name] || video.name}</span>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  const a = document.createElement('a');
                                  a.href = video.url;
                                  a.download = `${video.name}.mp4`;
                                  a.click();
                                }}
                              >
                                <Download className="h-4 w-4" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Completed videos */}
                  {collection && collection.videos && (
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-green-600 dark:text-green-400">
                        All {collection.totalVideos} Videos Ready
                      </div>
                      <div className="grid gap-2">
                        {collection.videos.map((video, idx) => (
                          <div key={idx} className="space-y-2">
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
                                a.download = `${video.name}-${request.bhk}BHK-${request.sqft}sqft.mp4`;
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
                      </div>
                    </div>
                  )}

                  {/* Status info */}
                  {request.payment_status === "processing" && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Clock className="h-4 w-4" />
                      <span>Waiting for admin approval...</span>
                    </div>
                  )}

                  {request.payment_status === "approved" && !progress && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Starting generation...</span>
                    </div>
                  )}

                  <div className="text-xs text-muted-foreground">
                    Created {new Date(request.created_at).toLocaleDateString()} at {new Date(request.created_at).toLocaleTimeString()}
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </main>

      <NavigationBar />
    </div>
  );
};

export default VideoStatus;
