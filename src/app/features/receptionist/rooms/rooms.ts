import { TableLoadingComponent } from '../../../shared/table-ui/table-ui';
import { TableEmptyComponent } from '../../../shared/table-ui/table-ui';
import { ActionButtonDirective } from '../../../shared/action-ui/action-button';
import { Component, OnInit, inject, signal } from "@angular/core";
import { watchClinic } from '../../../core/services/live-refresh';
import { ReceptionWarnings } from '../../../core/services/reception-warnings';
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { TranslateModule } from "@ngx-translate/core";
import { DialogModule } from "primeng/dialog";
import { MessageService } from "primeng/api";
import { firstValueFrom, Observable } from "rxjs";
import { ReceptionistLocale } from "../../../shared/receptionist-locale";
import { RoomService } from "../../../core/services/room.service";
import {
  RoomRecord,
  RoomWriteRequest,
} from "../../../core/models/room-api.model";
import { apiError } from "../../../core/services/reception-api";

@Component({
  selector: "app-receptionist-rooms",
  standalone: true,
  imports: [TableLoadingComponent, TableEmptyComponent, ActionButtonDirective, CommonModule, FormsModule, TranslateModule, DialogModule],
  templateUrl: "./rooms.html",
  styleUrl: "./rooms.css",
})
export class RoomsComponent implements OnInit {
  readonly locale = new ReceptionistLocale();
  readonly roomService = inject(RoomService);
  private messages = inject(MessageService);
  private warnings=inject(ReceptionWarnings,{optional:true}) ?? new ReceptionWarnings();
  readonly rooms = this.roomService.rooms;
  readonly loading = this.roomService.loading;
  readonly error = this.roomService.error;
  readonly isSubmitting = this.roomService.mutation.busy;
  readonly isAddRoomModalOpen = signal(false);
  readonly roomChanged = watchClinic(['rooms', 'capacity'], () => this.retry(),
    { busy: this.loading, notice: this.isAddRoomModalOpen, reads: [/^rooms$/i] });
  readonly formError = signal("");
  // Acknowledged requests in this view, not maintenance state inferred from isActive.
  readonly maintenanceRequests = signal<Record<number, boolean>>({});
  readonly maintenanceRoomId = signal<number | null>(null);
  editingId: number | null = null;
  newRoom: RoomWriteRequest = { name: "", capacity: 1, isActive: true };
  ngOnInit() {
    this.retry();
  }
  retry() {
    this.roomService.load();
  }
  openAddRoomModal() {
    this.roomChanged.set(false);
    this.editingId = null;
    this.newRoom = { name: "", capacity: 1, isActive: true };
    this.formError.set("");
    this.isAddRoomModalOpen.set(true);
  }
  closeAddRoomModal() {
    if (!this.isSubmitting()) this.isAddRoomModalOpen.set(false);
  }
  async edit(room: RoomRecord) {
    this.roomChanged.set(false);
    this.formError.set("");
    try {
      const current = await firstValueFrom(this.roomService.get(room.id));
      this.editingId = current.id;
      this.newRoom = {
        name: current.name,
        capacity: current.capacity,
        isActive: current.isActive,
      };
      this.isAddRoomModalOpen.set(true);
    } catch (error) {
      this.formError.set(apiError(error));
      this.warnings.show(this.formError());
    }
  }
  async saveNewRoom() {
    if (this.isSubmitting()) return;
    const request =
      this.editingId === null
        ? this.roomService.create(this.newRoom)
        : this.roomService.update(this.editingId, this.newRoom);
    await this.perform(request, true);
  }
  async delete(room: RoomRecord) {
    if (
      this.isSubmitting() ||
      !confirm(this.locale.text("DELETE_ROOM_CONFIRM", "Delete this room?"))
    )
      return;
    await this.perform(this.roomService.delete(room.id));
  }
  async setMaintenance(room: RoomRecord, maintenance: boolean) {
    if (
      this.isSubmitting() ||
      this.roomService.mutation.uncertain() ||
      this.maintenanceRoomId() !== null
    )
      return;
    this.maintenanceRoomId.set(room.id);
    try {
      if (
        await this.perform(this.roomService.maintenance(room.id, maintenance))
      ) {
        this.maintenanceRequests.update((requests) => ({
          ...requests,
          [room.id]: maintenance,
        }));
      }
    } finally {
      this.maintenanceRoomId.set(null);
    }
  }
  maintenanceState(id: number): boolean | null {
    const status=this.rooms().find(room=>room.id===id)?.status;
    return this.maintenanceRequests()[id] ?? (status==='Maintenance'?true:status==='Available'||status==='Occupied'?false:null);
  }
  private async perform(request: Observable<unknown>, close = false) {
    this.formError.set("");
    try {
      await firstValueFrom(request);
    } catch (error) {
      this.formError.set(apiError(error));
      this.warnings.show(this.formError());
      return false;
    }
    if (close) this.closeAddRoomModal();
    this.messages.add({
      severity: "success",
      summary: this.locale.text("SUCCESS", "Success"),
      detail: this.locale.text(
        "ROOM_OPERATION_SAVED",
        "Room change saved. The list will refresh separately.",
      ),
    });
    this.retry();
    return true;
  }
}
